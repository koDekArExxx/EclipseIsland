const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');const {JSDOM}=require('jsdom');
const root=path.join(__dirname,'../src'),tick=()=>new Promise(r=>setTimeout(r,1));
async function fixture(options={}){
 const dom=new JSDOM(fs.readFileSync(path.join(root,'recording-preview.html'),'utf8'),{runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,d=w.document,video=d.querySelector('video'),state={paused:true,ended:false,currentTime:0,duration:options.duration??120,readyState:0,volume:1,muted:false,playbackRate:1},seeks=[],actions=[],plays=[];let callback,unsubscribed=false,closed=false;
 for(const key of Object.keys(state))Object.defineProperty(video,key,{configurable:true,get:()=>state[key],set:value=>{state[key]=value;if(key==='currentTime')seeks.push(value);}});
 video.play=()=>{state.paused=false;let promise;if(options.deferred){promise=new Promise((resolve,reject)=>plays.push({resolve,reject}));}else{plays.push({});promise=Promise.resolve();queueMicrotask(()=>{if(!closed&&!state.paused)video.dispatchEvent(new w.Event('playing'));});}return promise;};
 video.pause=()=>{state.paused=true;queueMicrotask(()=>{if(!closed)video.dispatchEvent(new w.Event('pause'));});};video.load=()=>{};
 const trimRequests=[];let windowState={fullscreen:false,maximized:false};w.recordingPreview={info:async()=>({name:'Test clip.mp4',url:'eclipse-recording://video/'+'a'.repeat(32),bytes:1048576,duration:options.metadataDuration??120}),action:async action=>{actions.push(action);if(action==='fullscreen')windowState.fullscreen=!windowState.fullscreen;if(action==='exit-fullscreen')windowState.fullscreen=false;if(action==='maximize')windowState.maximized=!windowState.maximized;return {...windowState};},onState:fn=>{callback=fn;return ()=>unsubscribed=true;}};
 if(options.trim)w.recordingPreview.trim=async request=>{trimRequests.push(request);return options.trim(request);};
 w.eval(fs.readFileSync(path.join(root,'recording-preview.js'),'utf8'));await tick();
 return {w,d,video,state,seeks,actions,plays,trimRequests,metadata:()=>{state.readyState=1;video.dispatchEvent(new w.Event('loadedmetadata'));},emit:name=>video.dispatchEvent(new w.Event(name)),emitWindow:value=>callback(value),unsubscribed:()=>unsubscribed,close:()=>{closed=true;w.dispatchEvent(new w.Event('beforeunload'));dom.window.close();}};
}
test('video duration uses real metadata and falls back to the recording index for infinite WebM duration',async()=>{
 const f=await fixture({duration:90,metadataDuration:120});try{assert.equal(f.d.querySelector('#seek').disabled,true);f.metadata();assert.equal(f.d.querySelector('#seek').max,'90');assert.equal(f.d.querySelector('#duration').textContent,'1:30');assert.equal(f.d.querySelector('#seek').disabled,false);}finally{f.close();}
 const g=await fixture({duration:Infinity,metadataDuration:75});try{g.metadata();assert.equal(g.d.querySelector('#seek').max,'75');assert.equal(g.d.querySelector('#duration').textContent,'1:15');}finally{g.close();}
});
test('dragging previews its time without seeking on every input or fighting playback progress',async()=>{
 const f=await fixture();try{f.metadata();const seek=f.d.querySelector('#seek');seek.dispatchEvent(new f.w.Event('pointerdown'));seek.value='45';seek.dispatchEvent(new f.w.Event('input'));assert.equal(f.seeks.length,0);f.state.currentTime=8;f.emit('timeupdate');assert.equal(seek.value,'45');assert.equal(f.d.querySelector('#position').textContent,'0:45');seek.dispatchEvent(new f.w.Event('change'));await tick();assert.deepEqual(f.seeks,[45]);assert.equal(f.plays.length,2);assert.equal(f.state.paused,false);assert.equal(f.d.querySelector('#play').textContent,'Пауза');}finally{f.close();}
});
test('paused video stays paused after a seek; dragging to the end never jumps back to the start',async()=>{
 const f=await fixture();try{f.metadata();f.d.querySelector('#play').click();await tick();const seek=f.d.querySelector('#seek');seek.value='60';seek.dispatchEvent(new f.w.Event('input'));seek.dispatchEvent(new f.w.Event('change'));await tick();assert.equal(f.state.currentTime,60);assert.equal(f.state.paused,true);assert.equal(f.plays.length,1);f.d.querySelector('#play').click();await tick();seek.dispatchEvent(new f.w.Event('pointerdown'));seek.value='120';seek.dispatchEvent(new f.w.Event('input'));seek.dispatchEvent(new f.w.Event('change'));await tick();assert.equal(f.state.currentTime,120);assert.equal(f.state.paused,true);f.d.querySelector('#play').click();await tick();assert.equal(f.state.currentTime,0);}finally{f.close();}
});
test('late play promise failures do not undo a newer pause or show a false playback error',async()=>{
 const f=await fixture({deferred:true});try{f.metadata();assert.equal(f.plays.length,1);f.d.querySelector('#play').click();f.plays[0].reject(Object.assign(Error('old request'),{name:'AbortError'}));await tick();assert.equal(f.d.querySelector('#play').textContent,'Воспроизвести');assert.equal(f.d.querySelector('#message').textContent,'');f.d.querySelector('#play').click();f.plays[1].resolve();f.emit('playing');await tick();assert.equal(f.d.querySelector('#play').textContent,'Пауза');}finally{f.close();}
});
test('fullscreen and maximize use native preview actions and Escape exits fullscreen before closing',async()=>{
 const f=await fixture();try{f.metadata();f.d.querySelector('#fullscreen').click();await tick();assert.equal(f.actions.at(-1),'fullscreen');assert.equal(f.d.body.classList.contains('fullscreen'),true);f.d.querySelector('#maximize').click();await tick();assert.equal(f.actions.at(-1),'maximize');f.d.dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Escape'}));await tick();assert.equal(f.actions.at(-1),'exit-fullscreen');f.d.dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Escape'}));await tick();assert.equal(f.actions.at(-1),'close');assert.equal(f.state.paused,false);}finally{f.close();}
});
test('volume, speed and skip controls keep media state; closing releases the source and listeners',async()=>{
 const f=await fixture();try{f.metadata();f.d.querySelector('#forward').click();assert.equal(f.state.currentTime,5);const volume=f.d.querySelector('#volume');volume.value='0';volume.dispatchEvent(new f.w.Event('input'));assert.equal(f.state.volume,0);f.d.querySelector('#mute').click();assert.equal(f.state.volume,1);assert.equal(f.state.muted,false);f.d.querySelector('#speed').click();assert.equal(f.state.playbackRate,1.25);}finally{f.close();}assert.equal(f.unsubscribed(),true);assert.equal(f.video.hasAttribute('src'),false);
});

test('editor selects last 30 seconds, previews only the selection and saves a copy without changing the source',async()=>{
 const f=await fixture({duration:300,trim:()=>({item:{file:'C:/clips/moment.mp4',duration:30,bytes:1024}})});try{f.metadata();f.d.querySelector('#edit').click();await tick();assert.equal(f.d.querySelector('#editor').hidden,false);f.d.querySelector('#last30').click();assert.equal(Number(f.d.querySelector('#trim-start').value),270);assert.equal(Number(f.d.querySelector('#trim-end').value),300);assert.equal(f.state.currentTime,270);f.d.querySelector('#trim-play').click();await tick();f.state.currentTime=300;f.emit('timeupdate');await tick();assert.equal(f.state.paused,true);f.d.querySelector('#save-copy').click();await tick();assert.deepEqual(JSON.parse(JSON.stringify(f.trimRequests[0])),{start:270,end:300,duration:300,mode:'copy',destination:'copy'});assert.match(f.d.querySelector('#trim-status').textContent,/moment.mp4/);assert.match(f.video.src,/eclipse-recording:/);assert.equal(f.d.querySelector('#editor').hidden,false);}finally{f.close();}
});
test('cancelled replacement restores the original media source; successful replacement reloads the new revision',async()=>{
 let count=0;const f=await fixture({trim:()=>++count===1?{canceled:true}:{item:{url:'eclipse-recording://video/'+'a'.repeat(32)+'?v=2',name:'New.mp4',duration:30,bytes:1000}}});try{f.metadata();f.d.querySelector('#edit').click();f.d.querySelector('#last30').click();const old=f.video.src;f.d.querySelector('#save-replace').click();await tick();assert.equal(f.video.src,old);assert.match(f.d.querySelector('#trim-status').textContent,/отменено/);f.d.querySelector('#save-replace').click();await tick();assert.match(f.video.src,/v=2/);assert.equal(f.d.querySelector('#editor').hidden,true);}finally{f.close();}
});

test('video scale button cycles auto, fill and full frame without changing the source',async()=>{
 const f=await fixture();try{f.metadata();const stage=f.d.querySelector('#stage'),button=f.d.querySelector('#video-fit'),src=f.video.src;
 f.w.eval(fs.readFileSync(path.join(root,'video-fit.js'),'utf8'));
 for(const [object,key,value] of [[f.video,'videoWidth',1920],[f.video,'videoHeight',1080],[stage,'clientWidth',1000],[stage,'clientHeight',750]])Object.defineProperty(object,key,{configurable:true,value});
 f.w.dispatchEvent(new f.w.Event('resize'));assert.equal(f.video.classList.contains('fill-frame'),false);
 button.click();assert.equal(f.video.classList.contains('fill-frame'),true);button.click();assert.equal(f.video.classList.contains('fill-frame'),false);button.click();assert.equal(f.video.classList.contains('fill-frame'),false);
 Object.defineProperty(stage,'clientHeight',{configurable:true,value:600});f.w.dispatchEvent(new f.w.Event('resize'));assert.equal(f.video.classList.contains('fill-frame'),true);assert.equal(f.video.src,src);
 }finally{f.close();}
});
