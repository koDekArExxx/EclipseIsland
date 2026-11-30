const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Lyrics,selectRecord}=require('../electron/lyrics.cjs');
const {createNetworkFetch}=require('../electron/network-fetch.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const track={active:true,trackKey:'track',title:'Song (feat. Guest)',artist:'Artist & Guest',duration:180};
const record={trackName:'Song',artistName:'Artist',duration:181,syncedLyrics:'[00:00.00]One\n[00:10.00]Two'};
const reply=(body,status=200)=>new Response(status===404?'{}':JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
async function waitFor(check){for(let i=0;i<100;i++){if(check())return;await sleep(5);}assert.ok(check(),'state did not settle');}
test('catalog search recovers from exact-signature 404 and rejects another artist or recording',async()=>{
 const calls=[],service=new Lyrics(()=>{},{delay:0,requestGap:0,fetch:async url=>{calls.push(new URL(url));return url.includes('/get?')?reply({},404):reply([{...record,artistName:'Other'},{...record,duration:121},record]);}});
 try{service.update(true,track);await waitFor(()=>service.state.status==='ready');assert.equal(service.state.synced,true);assert.equal(calls.length,2);assert.equal(calls[1].pathname,'/api/search');assert.equal(calls[1].searchParams.get('track_name'),'Song');assert.equal(calls[1].searchParams.get('artist_name'),'Artist');assert.equal(service.state.lines[0].text,'One');}finally{service.stop();}
});
test('an unsynced duplicate can be replaced by a verified synced catalog record',async()=>{
 const service=new Lyrics(()=>{},{delay:0,requestGap:0,fetch:async url=>url.includes('/get?')?reply({plainLyrics:'Plain only'}):reply([record])});
 try{service.update(true,track);await waitFor(()=>service.state.status==='ready');assert.equal(service.state.synced,true);}finally{service.stop();}
});
test('temporary HTTPS failure retries the same track without another song event',async()=>{
 let calls=0;const updates=[],now=()=>1000;
 const service=new Lyrics(value=>updates.push(value),{now,delay:0,requestGap:0,retryDelays:[10],fetch:async()=>{if(++calls===1)throw TypeError('socket closed');return reply(record);}});
 try{
  service.update(true,track);
  await waitFor(()=>service.state.status==='ready');
  assert.deepEqual(updates.map(value=>value.status),['loading','error','ready']);
  const failure=updates[1];assert.equal(failure.reason,'network');assert.equal(failure.retryAt,1010);
  assert.equal(failure.trackKey,track.trackKey);assert.equal(service.state.trackKey,track.trackKey);assert.equal(calls,2);
 }finally{service.stop();}
});
test('manual retry bypasses a missing cache and stop cancels a pending retry',async()=>{
 let available=false,calls=0;const service=new Lyrics(()=>{},{delay:0,requestGap:0,retryDelays:[15],fetch:async()=>{calls++;return available?reply(record):reply({},404);}});
 try{service.update(true,track);await waitFor(()=>service.state.status==='missing');available=true;service.update(true,track,{force:true});await waitFor(()=>service.state.status==='ready');assert.equal(calls,4);
 service.fetch=async()=>{calls++;throw Error('offline');};service.update(true,track,{force:true});await waitFor(()=>service.state.status==='error');const before=calls;service.stop();await sleep(30);assert.equal(calls,before);
 }finally{service.stop();}
});
test('cached synced lyrics survive restart and can be displayed offline',async()=>{
 const dir=await fs.mkdtemp(path.join(process.cwd(),'.tmp-lyrics-')),cacheFile=path.join(dir,'lyrics-cache.json');
 const first=new Lyrics(()=>{},{cacheFile,delay:0,fetch:async()=>reply(record)});let second;
 try{first.update(true,track);await waitFor(()=>first.state.status==='ready');await first.flush();first.stop();let calls=0;second=new Lyrics(()=>{},{cacheFile,delay:0,fetch:async()=>{calls++;throw Error('offline');}});second.update(true,track);assert.equal(second.state.status,'ready');assert.equal(second.state.lines[1].text,'Two');assert.equal(calls,0);}finally{first.stop();second?.stop();await fs.rm(dir,{recursive:true,force:true});}
});
test('old lookups aborted during catalog search cannot publish lyrics for a new song',async()=>{
 let resolve;const service=new Lyrics(()=>{},{delay:0,requestGap:0,fetch:async url=>url.includes('Other')?reply({...record,trackName:'Other'}):url.includes('/get?')?reply({},404):new Promise(r=>resolve=r)});
 try{service.update(true,track);await waitFor(()=>resolve);service.update(true,{...track,trackKey:'new',title:'Other'});await waitFor(()=>service.state.status==='ready');resolve(reply([record]));await sleep(5);assert.equal(service.state.trackKey,'new');}finally{service.stop();}
});
test('search never substitutes a different artist or sped-up track just because it has timestamps',()=>{
 assert.equal(selectRecord([{...record,artistName:'Somebody'},{...record,duration:121}],track),null);assert.equal(selectRecord([{...record,trackName:'Song Live'}],track),null);
});
test('HTTPS transport uses Node first and Chromium only as a validated fallback',async()=>{
 let nodes=0,chromes=0;const fetch=createNetworkFetch({nodeFetch:async()=>{nodes++;throw Error('TLS socket closed');},chromiumFetch:async()=>{chromes++;return reply({ok:true});}});assert.equal((await fetch('https://example.test/x')).ok,true);assert.equal(nodes,1);assert.equal(chromes,1);await assert.rejects(fetch('http://example.test/x'),/HTTPS/);
});
test('a broken Chromium handshake is cooled down per host; HTTP errors are not retried through another stack',async()=>{
 let clock=1000,nodes=0,chromes=0;const request=createNetworkFetch({now:()=>clock,nodeFetch:async()=>{nodes++;throw Error('offline');},chromiumFetch:async()=>{chromes++;throw Error('handshake');}});
 await assert.rejects(request('https://example.test/x'));await assert.rejects(request('https://example.test/y'));assert.equal(nodes,2);assert.equal(chromes,1);clock+=300001;await assert.rejects(request('https://example.test/z'));assert.equal(chromes,2);
 const limited=createNetworkFetch({nodeFetch:async()=>reply({},429),chromiumFetch:async()=>{throw Error('must not bypass HTTP rate limits');}});assert.equal((await limited('https://example.test/')).status,429);
});
test('cancellation does not invoke the alternate transport or leave a queued network request',async()=>{
 const abort=new AbortController();let chromes=0;
 const request=createNetworkFetch({nodeFetch:async(_,options)=>{abort.abort();options.signal.throwIfAborted();},chromiumFetch:async()=>{chromes++;return reply({});}});
 await assert.rejects(request('https://example.test/',{signal:abort.signal}));assert.equal(chromes,0);
});

test('plain lyrics are retained offline too, without inventing synchronization',async()=>{
 const dir=await fs.mkdtemp(path.join(process.cwd(),'.tmp-lyrics-')),cacheFile=path.join(dir,'lyrics-cache.json');let calls=0;
 const a=new Lyrics(()=>{},{cacheFile,delay:0,requestGap:0,fetch:async url=>url.includes('/get?')?reply({plainLyrics:'First\nSecond'}):reply([])}),b=new Lyrics(()=>{},{cacheFile,delay:0,fetch:async()=>{calls++;throw Error('offline');}});
 try{a.update(true,track);await waitFor(()=>a.state.status==='ready');await a.flush();b.readCache();b.update(true,track);assert.equal(b.state.synced,false);assert.equal(b.state.text,'First\nSecond');assert.equal(calls,0);}finally{a.stop();b.stop();await fs.rm(dir,{recursive:true,force:true});}
});
