const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {ReplayMuxer}=require('../electron/replay-muxer.cjs'),{exportMP4}=require('../electron/mp4-export.cjs');
const binary=process.platform==='win32'?path.resolve(__dirname,'../electron/encoder/win-x64/ffmpeg.exe'):'/usr/bin/ffmpeg',available=spawnSync(binary,['-version'],{windowsHide:true}).status===0;
test('one continuous encoder stream produces independently seekable segments and a playable fast-start replay without quality loss',{skip:!available},async()=>{
 const base=path.resolve(__dirname,'../test-results/tmp');await fs.mkdir(base,{recursive:true});const root=await fs.mkdtemp(path.join(base,'muxer-'));let muxer;
 try{
  const source=path.join(root,'source.mp4');const create=spawnSync(binary,['-hide_banner','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=60','-f','lavfi','-i','sine=sample_rate=48000','-t','5','-c:v','libx264','-threads','2','-preset','veryfast','-g','60','-bf','2','-c:a','aac','-movflags','+frag_keyframe+empty_moov',source],{windowsHide:true});assert.equal(create.status,0,create.stderr?.toString());
  const entries=[];muxer=new ReplayMuxer(binary,root,entry=>entries.push(entry),{requireAudio:true});const data=await fs.readFile(source);
  for(let i=0;i<data.length;i+=65536)await muxer.append(data.subarray(i,i+65536));
  for(let i=0;i<100&&entries.length<3;i++)await new Promise(resolve=>setTimeout(resolve,10));assert.ok(entries.length>=3,'closed buffer segments must appear before stopping the continuous recorder');
  await muxer.finish();assert.ok(entries.length>=4);
  for(const entry of entries){const decode=spawnSync(binary,['-v','error','-xerror','-i',entry.file,'-frames:v','1','-an','-f','null','-'],{windowsHide:true});assert.equal(decode.status,0,decode.stderr?.toString());}
  const concatFile=path.join(root,'list.ffconcat');await fs.writeFile(concatFile,'ffconcat version 1.0\n'+entries.map(x=>"file '"+x.file.replace(/\\/g,'/')+"'\nduration "+x.duration.toFixed(6)).join('\n')+'\n');
  const modes=[],duration=entries.reduce((n,x)=>n+x.duration,0);const output=await exportMP4({file:path.join(root,'EclipseIsland-Replay.webm'),concatFile,duration,videoCodec:'h264',audioCodec:'aac'},{},(n,mode)=>modes.push(mode),{binary});assert.ok(modes.every(mode=>mode==='copy'));
  const full=spawnSync(binary,['-v','error','-xerror','-i',output,'-f','null','-'],{windowsHide:true});assert.equal(full.status,0,full.stderr?.toString());
  const seek=spawnSync(binary,['-v','error','-xerror','-ss','2.4','-i',output,'-frames:v','1','-f','null','-'],{windowsHide:true});assert.equal(seek.status,0,seek.stderr?.toString());
  const bytes=await fs.readFile(output),atoms=[];for(let offset=0;offset+8<=bytes.length;){const size=bytes.readUInt32BE(offset);atoms.push(bytes.toString('ascii',offset+4,offset+8));if(size<8)break;offset+=size;}assert.ok(atoms.indexOf('moov')<atoms.indexOf('mdat'));
  const frameHashes=file=>{const r=spawnSync(binary,['-v','error','-i',file,'-map','0:v:0','-an','-f','framemd5','-'],{windowsHide:true,maxBuffer:2000000});assert.equal(r.status,0,r.stderr?.toString());return r.stdout.toString().split('\n').filter(line=>line&&!line.startsWith('#')).map(line=>line.split(',').at(-1).trim());};
  assert.deepEqual(frameHashes(output),frameHashes(source),'stream-copy replay must preserve every decoded source frame');
  const audio=spawnSync(binary,['-v','error','-i',output,'-map','0:a:0','-c:a','pcm_s16le','-ar','48000','-f','s16le','pipe:1'],{windowsHide:true,maxBuffer:1000000});
  assert.equal(audio.status,0,audio.stderr?.toString());
  const samplesPerSecond=48000;
  assert.ok(audio.stdout.length>=samplesPerSecond*2*4.9);
  for(let second=0;second<5;second++){
   const audioWindow=audio.stdout.subarray(second*samplesPerSecond*2,(second+1)*samplesPerSecond*2);
   let sum=0;
   for(let offset=0;offset+1<audioWindow.length;offset+=2)sum+=Math.abs(audioWindow.readInt16LE(offset));
   assert.ok(sum/(audioWindow.length/2)>500,'audio is present throughout the saved clip');
  }

 }finally{muxer?.abort();await fs.rm(root,{recursive:true,force:true});}
});

test('game replay saves playable VP8 with audio before stopping capture, without encoding again',{skip:!available},async()=>{
 const {ReplayController,replayConfig}=require('../electron/replay.cjs');
 const {CaptureStore}=require('../electron/capture-store.cjs');
 const base=path.resolve(__dirname,'../test-results/tmp');await fs.mkdir(base,{recursive:true});
 const root=await fs.mkdtemp(path.join(base,'game-replay-'));
 const replay=Object.create(ReplayController.prototype);
 try{
  const source=path.join(root,'source.webm'),videos=path.join(root,'videos');
  const create=spawnSync(binary,['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','5','-c:v','libvpx','-deadline','realtime','-cpu-used','6','-threads','2','-g','24','-c:a','libopus',source],{windowsHide:true});
  assert.equal(create.status,0,create.stderr?.toString());
  const store=new CaptureStore(path.join(root,'data'),root),modes=[],messages=[];
  await store.saveSettings({...store.settings,folder:videos,replayEnabled:true,replaySeconds:15});
  Object.assign(replay,{
   root,binary,videoStore:store,settings:store.settings,config:replayConfig(store.settings),
   state:{status:'buffering'},segments:[],onUpdate(){},onProtection(){},Muxer:ReplayMuxer,
   window:{isDestroyed:()=>false,destroy(){},webContents:{send:(_,action)=>messages.push(action)}},
   exportMP4:(entry,settings,progress,options)=>{
    assert.equal(options.copyOnly,true);
    return exportMP4(entry,settings,(value,mode)=>{modes.push(mode);progress(value);},options);
   }
  });
  assert.equal(replay.config.fps,60);
  replay.startMuxer('video/webm;codecs=vp8,opus');
  assert.equal(replay.requestSave().ok,true);
  assert.equal(replay.requestSave().ok,false);
  const bytes=await fs.readFile(source);
  for(let offset=0;offset<bytes.length;offset+=8192)await replay.muxer.append(bytes.subarray(offset,offset+8192));
  for(let i=0;i<220&&!replay.state.lastSaved&&!replay.state.error;i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(replay.state.lastSaved,replay.state.error||'A complete clip should be saved while the encoder still runs');
  assert.equal(replay.muxer.ending,undefined);
  assert.deepEqual(messages,['snapshot']);
  assert.ok(modes.length&&modes.every(mode=>mode==='webm-copy'));
  const [entry]=await store.list();
  assert.match(entry.file,/\.webm$/);
  const decode=spawnSync(binary,['-v','error','-xerror','-i',entry.file,'-map','0:v:0','-map','0:a:0','-f','null','-'],{windowsHide:true});
  assert.equal(decode.status,0,decode.stderr?.toString());
  await replay.finish();
  assert.equal(replay.state.status,'off');
 }finally{
  replay.muxer?.abort();
  await replay.saving?.catch(()=>{});
  clearTimeout(replay.snapshotTimer);
  await fs.rm(root,{recursive:true,force:true});
 }
});
