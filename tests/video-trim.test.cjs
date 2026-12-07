const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');const {spawnSync}=require('node:child_process');
const {selection,trimArgs,trimVideo,availableName,probe}=require('../electron/video-trim.cjs');
const {CaptureStore}=require('../electron/capture-store.cjs');
test('trim bounds, duration and save modes are validated; lossless keeps video and all audio streams',()=>{
 for(const range of [{start:-1,end:3},{start:4,end:2},{start:0,end:11},{start:NaN,end:3},{start:9.99,end:10},{start:1,end:3,mode:'bad'},{start:1,end:3,destination:'bad'}])assert.throws(()=>selection(range,10));
 assert.throws(()=>selection({start:0,end:2},NaN));
 const range=selection({start:1,end:4},10),args=trimArgs('x.mp4','tmp.part',range);assert.deepEqual(range,{start:1,end:4,mode:'copy',destination:'copy'});assert.equal(args[args.indexOf('-c')+1],'copy');assert.ok(args.includes('0:a?'));assert.ok(args.includes('+faststart'));assert.ok(trimArgs('x.webm','tmp.part',{...range,mode:'exact'}).includes('libvpx-vp9'));
});
test('custom export names persist in the recording index; automatic copy names never overwrite',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'eclipse-trim-'));try{const file=path.join(root,'мой момент.mp4'),store=new CaptureStore(path.join(root,'data'),root);await fs.writeFile(file,'video');const first=await availableName(file);await fs.writeFile(first,'old');assert.notEqual(await availableName(file),first);await store.importVideo({id:'a'.repeat(32),file});assert.equal(new CaptureStore(path.join(root,'data'),root).get('a'.repeat(32)).file,file);}finally{await fs.rm(root,{recursive:true,force:true});}
});
// Opt in to a real FFmpeg integration test, using the system or an explicitly provided executable.
const binary=process.env.ECLIPSE_TEST_FFMPEG;
test('real MP4/WebM trim preserves audio, exact duration, source on failure and safe replacement',{skip:!binary},async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'eclipse-ffmpeg-'));try{
 for(const ext of ['mp4','webm']){
 const file=path.join(root,'source.'+ext),webm=ext==='webm';const generated=spawnSync(binary,['-v','error','-y','-f','lavfi','-i','testsrc2=size=160x90:rate=30','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','8','-c:v',webm?'libvpx-vp9':'libx264','-g','60','-c:a',webm?'libopus':'aac',file],{encoding:'utf8'});assert.equal(generated.status,0,generated.stderr);
 const entry={id:'a'.repeat(32),file,duration:8,createdAt:1},original=await fs.readFile(file);const target=await availableName(file);
 const copy=await trimVideo(entry,{start:2.4,end:5.4,mode:'copy',destination:'copy'},target,()=>{},{binary});assert.ok(copy.duration>2.7&&copy.duration<5.3,`copy duration ${copy.duration}`);assert.ok(copy.bytes<original.length);assert.deepEqual(await fs.readFile(file),original);
 const streams=spawnSync(binary,['-hide_banner','-i',target],{encoding:'utf8'}).stderr;assert.match(streams,/Audio:/);assert.match(streams,/Video:/);
 await assert.rejects(trimVideo(entry,{start:1,end:3,destination:'copy'},target,()=>{},{binary}));assert.deepEqual(await fs.readFile(file),original);
 await assert.rejects(trimVideo(entry,{start:7,end:10,destination:'replace'},file,()=>{},{binary}));assert.deepEqual(await fs.readFile(file),original);
 const replaced=await trimVideo(entry,{start:2.4,end:5.4,mode:'exact',destination:'replace'},file,()=>{},{binary});assert.equal(replaced.id,entry.id);assert.ok(Math.abs(replaced.duration-3)<.15,`exact duration ${replaced.duration}`);assert.ok(Math.abs(await probe(binary,file)-3)<.15);assert.notDeepEqual(await fs.readFile(file),original);assert.equal((await fs.readdir(root)).some(x=>x.endsWith('.part')),false);
 }
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
