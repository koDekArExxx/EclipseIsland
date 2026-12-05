const {backgroundWindowOptions}=require('./window-style.cjs');
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {ReplayMuxer}=require('./replay-muxer.cjs');
const {exportMP4,verifyEncoder}=require('./mp4-export.cjs');
const gameProfiles={
 'game-fullhd':{height:1080,fps:60,softwareFPS:30,bitrateLimit:30,maxWidth:2560,fallbackHeight:720,fallbackFPS:30},
 'game-hd':{height:720,fps:30,bitrateLimit:8,maxWidth:1600,fallbackHeight:540,fallbackFPS:24},
 'game-eco':{height:540,fps:24,bitrateLimit:4,maxWidth:1280,fallbackHeight:360,fallbackFPS:18}
};
function replayConfig(settings){
 const custom=settings.replayProfile==='custom';
 const profile=custom
  ? {height:settings.replayHeight,fps:settings.replayFPS,bitrate:settings.replayBitrate}
  : Object.hasOwn(gameProfiles,settings.replayProfile)?gameProfiles[settings.replayProfile]:gameProfiles['game-fullhd'];
 const pick=(key,base,fallback)=>settings[key]??settings[base]??fallback;
 return {mode:'replay',custom,quality:custom?settings.replayQuality||'auto':'auto',...profile,codec:'auto',countdown:0,maxMinutes:0,maxSizeMB:0,source:settings.source||'',excludeIsland:settings.excludeIsland,
 microphone:pick('replayMicrophone','microphone',false),noiseSuppression:pick('replayNoiseSuppression','noiseSuppression',true),echoCancellation:pick('replayEchoCancellation','echoCancellation',true),autoGainControl:pick('replayAutoGainControl','autoGainControl',false),micHighPass:!!settings.replayMicHighPass,micCompressor:!!settings.replayMicCompressor,
 systemAudio:pick('replaySystemAudio','systemAudio',true),systemVolume:pick('replaySystemVolume','systemVolume',100),micVolume:pick('replayMicVolume','micVolume',100),audioBitrate:pick('replayAudioBitrate','audioBitrate',192)};
}
class ReplayController{
 constructor(electron,directory,videoStore,onUpdate,onProtection,options={}){
  Object.assign(this,{e:electron,root:path.join(directory,'replay-buffer'),videoStore,onUpdate,onProtection,exportMP4:options.exportMP4||exportMP4,verifyEncoder:options.verifyEncoder||verifyEncoder,Muxer:options.Muxer||ReplayMuxer});this.state={status:'off',bufferSeconds:0,bytes:0};this.segments=[];this.lifecycle=Promise.resolve();this.configKey='';
  const trusted=event=>!!this.window&&!this.window.isDestroyed()&&event.sender===this.window.webContents;
  const ipc=electron.ipcMain;
  ipc.handle('replay-worker:init',event=>{if(!trusted(event))throw Error('Unknown replay worker');return this.config;});
  ipc.handle('replay-worker:format',(event,{mimeType}={})=>{
   if(!trusted(event)||this.muxer)throw Error('Replay closed');
   this.startMuxer(mimeType);
   return {ok:true};
  });
  ipc.handle('replay-worker:chunk',async(event,bytes)=>{
   if(!trusted(event)||!this.muxer)throw Error('Replay closed');
   await this.muxer.append(bytes);
   return {ok:true};
  });
  ipc.handle('replay-worker:finish',async(event,value)=>{if(!trusted(event))throw Error('Replay closed');await this.finish(value);return {ok:true};});
  ipc.on('replay-worker:state',(event,value)=>{if(!trusted(event))return;if(Array.isArray(value.audioWarnings))this.publish({warnings:value.audioWarnings});if(value.status==='recording'){clearTimeout(this.startTimer);this.state={...this.state,status:'buffering',codec:value.codec,capturePath:value.capturePath,sourceFPS:value.sourceFPS,width:value.width,height:value.height,targetFPS:value.targetFPS,videoBitrate:value.videoBitrate,encodingEfficiency:value.encodingEfficiency,warnings:Array.isArray(value.warnings)?value.warnings:[]};this.publish();}});
 }
 snapshot(){return {...this.state,active:!!this.window,saving:!!this.saving||!!this.saveRequested};}
 publish(patch={}){this.state={...this.state,...patch};this.onUpdate(this.snapshot());}
 configure(settings,allowed=true){this.settings={...settings};const key=JSON.stringify(replayConfig(settings));this.lifecycle=this.lifecycle.catch(()=>{}).then(async()=>{if(!settings.replayEnabled||!allowed){await this.stop();this.publish({status:settings.replayEnabled?'suspended':'off'});return;}if(this.window&&this.configKey===key)return;await this.stop();this.configKey=key;try{await this.start(settings);}catch(error){await this.finish({error:error.message});}});return this.lifecycle;}
 suspend(){return this.configure(this.settings||this.videoStore.settings,false);}
 async start(settings){
  this.publish({status:'starting',error:null});this.binary=await this.verifyEncoder();await fs.rm(this.root,{recursive:true,force:true});await fs.mkdir(this.root,{recursive:true});this.segments=[];
  const disk=await fs.statfs(this.root);
  if(Number(disk.bavail)*Number(disk.bsize)<256*1024*1024)throw Error('Для буфера повтора нужно хотя бы 256 МБ на диске');
  const sources=await this.e.desktopCapturer.getSources({types:['screen','window'],thumbnailSize:{width:0,height:0}}),display=String(this.e.screen?.getPrimaryDisplay?.()?.id);
  const desktop=sources.find(x=>x.display_id===display&&x.id.startsWith('screen:'))||sources.find(x=>x.id.startsWith('screen:'));
  const source=settings.source?sources.find(x=>x.id===settings.source):desktop;
  if(!source)throw Error('Выберите доступный экран для повтора');
  this.config={...replayConfig(settings),sourceId:source.id,loopbackSourceId:desktop?.id};
  this.onProtection(this.config);
  const window=new this.e.BrowserWindow({...backgroundWindowOptions(process.platform),width:32,height:32,webPreferences:{preload:path.join(__dirname,'capture-preload.cjs'),additionalArguments:['--eclipse-replay'],partition:'eclipse-replay',contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}});this.window=window;
  const allowed=contents=>this.window===window&&contents===window.webContents;
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',event=>event.preventDefault());
  window.webContents.session.setPermissionCheckHandler((contents,type)=>allowed(contents)&&['media','display-capture'].includes(type));window.webContents.session.setPermissionRequestHandler((contents,type,callback)=>callback(allowed(contents)&&['media','display-capture'].includes(type)));
  window.webContents.session.setDisplayMediaRequestHandler((request,callback)=>callback(this.window===window&&request.frame===window.webContents.mainFrame?{video:source,...(this.config.systemAudio?{audio:'loopback'}:{})}:null));
  window.webContents.on('render-process-gone',()=>{if(this.window===window)this.finish({error:'Процесс повтора остановился'});});window.on('closed',()=>{if(this.window===window)this.finish({error:'Окно повтора закрыто'});});
  this.publish({status:'starting',bufferSeconds:0,bytes:0,error:null});this.startTimer=setTimeout(()=>this.finish({error:'Источник повтора не ответил'}),30000);this.startTimer.unref?.();await window.loadFile(path.join(__dirname,'../src/capture-worker.html'));
 }
 startMuxer(mimeType){
  if(typeof mimeType!=='string'||!/^video\/(?:mp4|webm|x-matroska);\s*codecs="?(?:avc1(?:\.[a-f0-9]{6})?|h264|vp8)(?:,\s*(?:mp4a\.40\.2|opus))?"?$/i.test(mimeType))throw Error('Неизвестный формат повтора');
  const videoCodec=/avc1|h264/i.test(mimeType)?'h264':'vp8';
  const audioCodec=/mp4a/i.test(mimeType)?'aac':/opus/i.test(mimeType)?'opus':'unknown';
  const muxer=new this.Muxer(this.binary,this.root,async segment=>{
   this.segments.push({...segment,videoCodec,audioCodec});
   await this.trim();
   if(this.saveRequested)this.saveBuffered();
  },{requireAudio:audioCodec!=='unknown'});
  this.muxer=muxer;
  muxer.done.catch(error=>{if(this.muxer===muxer&&!this.finishing)this.finish({error:error.message});});
 }
 saveBuffered(){
  if(!this.saveRequested)return;
  clearTimeout(this.snapshotTimer);
  this.saveSnapshot().catch(error=>{this.saveRequested=false;this.publish({error:error.message});});
 }
 async trim(){
  const maxSeconds=this.settings.replaySeconds,maxBytes=this.settings.replayMaxMB>0?this.settings.replayMaxMB*1048576:Infinity;
  let seconds=this.segments.reduce((n,x)=>n+x.duration,0),bytes=this.segments.reduce((n,x)=>n+x.bytes,0);
  while(this.segments.length>1&&(seconds-this.segments[0].duration>=maxSeconds||bytes>maxBytes)){
   const first=this.segments[0];if(first.locked)break;this.segments.shift();seconds-=first.duration;bytes-=first.bytes;await fs.unlink(first.file).catch(()=>{});
  }
  this.publish({bufferSeconds:Math.min(seconds,this.settings.replaySeconds),bytes});
 }
 requestSave(){
  if(this.saving||this.saveRequested)return {ok:false,error:'Предыдущий повтор ещё сохраняется'};
  if(!this.window||this.state.status!=='buffering')return {ok:false,error:'Сначала включите мгновенный повтор и дождитесь захвата экрана'};
  this.saveRequested=true;
  this.publish({saveProgress:0,error:null});
  this.snapshotTimer=setTimeout(()=>this.saveBuffered(),3500);
  this.snapshotTimer.unref?.();
  this.window.webContents.send('replay-worker:command','snapshot');
  return {ok:true};
 }
 async saveSnapshot(){
  this.saveRequested=false;if(this.saving)return;if(!this.segments.length)throw Error('Буфер пока пуст');
  const selected=[];let seconds=0;for(const item of [...this.segments].reverse()){selected.unshift(item);seconds+=item.duration;if(seconds>=this.settings.replaySeconds)break;}
  for(const item of selected)item.locked=true;
  const webm=!this.config.custom&&selected[0].videoCodec==='vp8';
  const duration=this.config.custom?Math.min(seconds,this.settings.replaySeconds):seconds;
  const run=async()=>{
   let concatFile;
   try{
    const folder=this.videoStore.settings.folder;
    await fs.mkdir(folder,{recursive:true});
    const id=crypto.randomBytes(16).toString('hex'),createdAt=Date.now();
    const prefix=path.join(folder,'EclipseIsland-Replay-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+id.slice(0,6));
    concatFile=path.join(this.root,'replay-'+id+'.ffconcat');
    const escape=value=>value.replace(/'/g,"'\\''");
    const inputs=selected.map(item=>"file '"+escape(item.file.replace(/\\/g,'/'))+"'"+'\nduration '+item.duration.toFixed(6));
    await fs.writeFile(concatFile,'ffconcat version 1.0\n'+inputs.join('\n')+'\n');
    const videoCodec=selected.every(x=>x.videoCodec==='h264')?'h264':selected[0].videoCodec;
    const audioCodec=selected[0].audioCodec;
    const entry={id,file:prefix+(webm?'.source.webm':'.webm'),duration,concatFile,startOffset:Math.max(0,seconds-duration),videoCodec,audioCodec};
    const output=await this.exportMP4(entry,{...this.settings,bitrate:this.state.videoBitrate?this.state.videoBitrate/1000000:this.settings.replayBitrate,audioBitrate:this.config.audioBitrate},progress=>this.publish({saveProgress:Math.floor(progress)}),{binary:this.binary,container:webm?'webm':'mp4',copyOnly:!this.config.custom});
    const stat=await fs.stat(output);
    await this.videoStore.importVideo({id,file:output,name:path.basename(output),duration,bytes:stat.size,createdAt,format:webm?'webm':'mp4',videoCodec:webm?videoCodec:'h264',audioCodec:webm?audioCodec:audioCodec==='unknown'?'unknown':'aac',replay:true,indexedDuration:true});this.publish({lastSaved:id,error:null});
   }finally{
    if(concatFile)await fs.unlink(concatFile).catch(()=>{});
    for(const item of selected)item.locked=false;
   }
  };
  this.saving=run();this.publish({saveProgress:0});try{await this.saving;}finally{this.saving=null;this.publish();await this.trim();}
 }
 async stop(){
  if(this.window&&!this.stopping){this.stopping=new Promise(resolve=>this.stopResolve=resolve);this.window.webContents.send('replay-worker:command','stop');this.stopTimer=setTimeout(()=>this.finish({error:'Буфер остановлен по таймеру'}),12000);this.stopTimer.unref?.();}
  if(this.stopping)await this.stopping;await this.finishingTask;await this.saving?.catch(()=>{});this.segments=[];await fs.rm(this.root,{recursive:true,force:true}).catch(()=>{});
 }
 finish(value={}){
  if(this.finishingTask)return this.finishingTask;
  this.finishing=true;
  this.finishingTask=Promise.resolve().then(()=>this.finishWorker(value)).finally(()=>{
   this.finishingTask=null;
   this.finishing=false;
   this.stopResolve?.();
   this.stopping=null;
   this.stopResolve=null;
  });
  return this.finishingTask;
 }
 async finishWorker(value){
  const saveOnFinish=this.saveRequested&&!value.error;
  clearTimeout(this.startTimer);clearTimeout(this.stopTimer);clearTimeout(this.snapshotTimer);this.saveRequested=false;
  const window=this.window;this.window=null;if(window&&!window.isDestroyed())window.destroy();
  const muxer=this.muxer;this.muxer=null;
  if(muxer){
   try{if(value.error)muxer.abort();await muxer.finish();}catch(error){value={...value,error:value.error||error.message};}
  }
  if(saveOnFinish&&!value.error)await this.saveSnapshot().catch(error=>{value={...value,error:error.message};});
  this.onProtection(null);
  this.saveRequested=false;this.publish({status:value.error?'error':'off',error:value.error||null,bufferSeconds:0});
 }
}
module.exports={ReplayController,replayConfig};
