const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {Lyrics}=require('../electron/lyrics.cjs');
const {parseLRC,indexAt}=require('../src/lyrics-core.js');
const cross=require('../src/crosshair-core.js');
const {sanitize,defaults}=require('../electron/settings.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const seekModule=()=>import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(require.resolve('../src/media-seek.js'))).toString('base64'));
const track=(trackKey,title='Song')=>({active:true,trackKey,title,artist:'Artist',duration:180});
const response=value=>({ok:true,status:200,headers:new Headers(),text:async()=>JSON.stringify(value)});
test('seek holds requested position through stale timeline packets, then accepts confirmation, errors and new tracks',async()=>{
 const {SeekState}=await seekModule();let now=0;const seek=new SeekState(()=>now),media={...track('a'),position:5,playing:true};
 const id=seek.begin(media,90);assert.equal(seek.position(media),90);seek.settle(id,true);now=400;
 assert.equal(seek.accept(media,{trackKey:'a',position:5}).position,undefined);assert.equal(seek.position(media),90.4);
 assert.equal(seek.accept(media,{trackKey:'a',position:90.4}).position,90.4);assert.equal(seek.position(media),null);
 const bad=seek.begin(media,40);seek.settle(bad,false);assert.equal(seek.position(media),null);
 seek.begin(media,40);assert.equal(seek.accept(media,{trackKey:'b',position:0}).position,0);assert.equal(seek.position(media),null);
 const latest=seek.begin(media,80);seek.settle(bad,false);assert.equal(seek.pending.id,latest);now+=2600;assert.equal(seek.position(media),null);
});
test('LRC handles multiple timestamps, offsets, empty instrumental breaks and backward seeks',()=>{
 const lines=parseLRC('[offset:500]\n[00:01.50][00:03.000]One\n[00:02.00]\n[ar:Artist]\n[00:70]invalid');
 assert.deepEqual(lines,[{at:1,text:'One'},{at:1.5,text:''},{at:2.5,text:'One'}]);
 assert.equal(indexAt(lines,.1),-1);assert.equal(indexAt(lines,2.6),2);assert.equal(indexAt(lines,1.6),1);assert.equal(indexAt(lines,1.1),0);
});
test('lyrics are opt in, encode the track signature and discard late results after track change or disabling',async()=>{
 const requests=[],updates=[];const lyrics=new Lyrics(v=>updates.push(v),{delay:0,requestGap:0,fetch:(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}))});
 try{
  lyrics.update(false,track('a'));await sleep(5);assert.equal(requests.length,0);assert.equal(defaults.showLyrics,false);
  lyrics.update(true,track('a','Song & One'));await sleep(5);assert.equal(new URL(requests[0].url).searchParams.get('track_name'),'Song & One');
  lyrics.update(true,track('b','Other'));await sleep(5);assert.equal(requests[0].options.signal.aborted,true);
  requests[0].resolve(response({syncedLyrics:'[00:01]Old'}));await sleep(0);assert.notEqual(lyrics.state.status,'ready');
  requests[1].resolve(response({syncedLyrics:'[00:01]New\n[00:03]Next'}));await sleep(0);assert.equal(lyrics.state.trackKey,'b');assert.equal(lyrics.state.lines[0].text,'New');
  const count=requests.length;lyrics.update(true,{...track('b','Other'),position:45,playing:true});await sleep(5);assert.equal(requests.length,count);
  lyrics.update(false,track('b','Other'));assert.equal(lyrics.state.status,'off');assert.equal(lyrics.state.lines,undefined);
 }finally{lyrics.stop();}
});
test('lyrics cache plain text, distinguish missing tracks and honor a rate-limit cooldown',async()=>{
 let now=1000,calls=0;const lyrics=new Lyrics(()=>{},{now:()=>now,delay:0,requestGap:0,fetch:async()=>{calls++;return response({plainLyrics:'Plain line'});}});
 try{
  lyrics.update(true,track('a'));await sleep(10);assert.equal(lyrics.state.synced,false);assert.equal(lyrics.state.text,'Plain line');
  const beforeCache=calls;lyrics.update(false,track('a'));lyrics.update(true,track('a'));assert.equal(lyrics.state.status,'ready');assert.equal(calls,beforeCache);
  lyrics.fetch=async()=>({status:404});lyrics.update(true,track('b','Missing'));await sleep(10);assert.equal(lyrics.state.status,'missing');
  lyrics.fetch=async()=>({status:429,headers:new Headers({'retry-after':'120'})});lyrics.update(true,track('c','Limit'));await sleep(10);assert.equal(lyrics.state.status,'error');assert.equal(lyrics.cooldown,121000);
  lyrics.update(true,track('d','Later'));assert.ok(lyrics.timer._idleTimeout>=120000);
 }finally{lyrics.stop();}
});
test('crosshair presets, continuous pixel strokes, colors and settings round trip are bounded',()=>{
 for(const id of Object.keys(cross.presets)){const bits=cross.pattern(id);assert.equal(cross.valid(bits),true);assert.ok(bits.includes('1'));}
 let bits=cross.line('0'.repeat(441),[0,0],[20,20],'1');for(let i=0;i<21;i++)assert.equal(bits[i*22],'1');bits=cross.line(bits,[0,0],[20,20],'0');assert.equal(bits,'0'.repeat(441));
 const s=sanitize({crosshairEnabled:true,crosshairPreset:'custom',crosshairPixels:'1'.repeat(441),crosshairColor:'#ABCDEF',crosshairScale:900,crosshairOpacity:-1});assert.equal(s.crosshairColor,'#abcdef');assert.equal(s.crosshairScale,8);assert.equal(s.crosshairOpacity,15);assert.deepEqual(sanitize(JSON.parse(JSON.stringify(s))),s);
 assert.equal(sanitize({crosshairPixels:'<script>',crosshairPreset:'__proto__',crosshairColor:'url(x)'}).crosshairPreset,'cross');assert.equal(defaults.crosshairEnabled,false);
});

test('crosshair size preserves tenths through settings saves, including sizes smaller than one cell',()=>{
 for(const n of [.5,.7,1,1.1,1.9,2.5,7.9,8]){const s=sanitize({crosshairScale:n});assert.equal(s.crosshairScale,n);assert.equal(sanitize(JSON.parse(JSON.stringify(s))).crosshairScale,n);}
 assert.equal(sanitize({crosshairScale:1.96}).crosshairScale,2);assert.equal(sanitize({crosshairScale:-1}).crosshairScale,.5);assert.equal(sanitize({crosshairScale:NaN}).crosshairScale,2);
});
