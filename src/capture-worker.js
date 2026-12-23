/* Dedicated recorder renderer. No media data is kept for the whole recording. */
(async()=>{
 const api=window.captureWorker,streams=[],warnings=[];let recorder,audio,metrics,draw,videoFrame,audioRetry,started=null,pausedAt=null,pausedMS=0,stopping=false,finished=false,queue=Promise.resolve(),queued=0,config,cancelled=false;
 const video=document.querySelector('video'),canvas=document.querySelector('canvas');
 const elapsed=()=>started!==null?Math.max(0,((pausedAt??performance.now())-started-pausedMS)/1000):0;
 function cleanup(){clearInterval(audioRetry);clearInterval(metrics);clearInterval(draw);if(videoFrame!==undefined)video.cancelVideoFrameCallback?.(videoFrame);for(const stream of streams)for(const track of stream.getTracks())track.stop();video.srcObject=null;audio?.close().catch(()=>{});}
 async function finish(error){if(finished)return;finished=true;cleanup();try{await queue;}catch(e){error=error||e.message;}await api.finish({duration:elapsed(),error:error||null});}
 async function stop(error){if(stopping)return;stopping=true;cancelled=true;if(recorder&&recorder.state!=='inactive'){recorder.addEventListener('stop',()=>finish(error),{once:true});recorder.stop();}else await finish(error);}
 api.on(command=>{
  if(command==='stop')stop();
  if(command==='snapshot'&&config?.mode==='replay'&&recorder?.state==='recording')recorder.requestData();
  if(command==='pause'&&recorder?.state==='recording'){recorder.pause();pausedAt=performance.now();api.report({status:'paused',elapsed:elapsed()});}
  if(command==='resume'&&recorder?.state==='paused'){pausedMS+=performance.now()-pausedAt;pausedAt=null;recorder.resume();api.report({status:'recording',elapsed:elapsed()});}
 });
 try{
  config=await api.init();
  for(let seconds=config.countdown;seconds>0&&!cancelled;seconds--){api.report({status:'countdown',remaining:seconds});await new Promise(resolve=>setTimeout(resolve,1000));}
  if(cancelled)return;
  const videoRequest={height:{ideal:config.height},frameRate:{ideal:config.fps,max:config.fps}};
  const desktopVideo={mandatory:{chromeMediaSource:'desktop',chromeMediaSourceId:config.sourceId,maxFrameRate:config.fps,maxHeight:config.height,maxWidth:Math.min(8192,config.height*4)}};
  const loopback={mandatory:{chromeMediaSource:'desktop'}};
  let screen;
  try{screen=await navigator.mediaDevices.getDisplayMedia({video:videoRequest,audio:config.systemAudio});}
  catch(error){
   if(error.name!=='InvalidStateError')throw error;
   if(config.systemAudio){
    try{screen=await navigator.mediaDevices.getUserMedia({video:desktopVideo,audio:loopback});}
    catch(error){if(!['NotReadableError','NotFoundError','OverconstrainedError','NotSupportedError'].includes(error.name))throw error;}
   }
   screen??=await navigator.mediaDevices.getUserMedia({video:desktopVideo,audio:false});
  }
  streams.push(screen);
  if(cancelled){cleanup();return;}
  const screenTrack=screen.getVideoTracks()[0];screenTrack.addEventListener('ended',()=>stop());
  let sourceSettings=screenTrack.getSettings();
  if(!sourceSettings.width||!sourceSettings.height){video.srcObject=screen;await video.play();sourceSettings={...sourceSettings,width:video.videoWidth||1920,height:video.videoHeight||1080};}
  const aspect=sourceSettings.width/sourceSettings.height;
  const maxHeight=Math.min(config.height,(config.maxWidth??Infinity)/aspect);
  let height=Math.max(2,Math.floor(Math.min(maxHeight,sourceSettings.height)/2)*2),width=Math.max(2,Math.round(height*aspect/2)*2);
  const requestedAudio=config.systemAudio||config.microphone;
  const audioSuffix=requestedAudio?',opus':'';
  const h264=['video/mp4;codecs=avc1'+(requestedAudio?',mp4a.40.2':''),...(requestedAudio?['video/mp4;codecs=avc1,opus']:[]),'video/webm;codecs=h264'+audioSuffix];
  const vp8='video/webm;codecs=vp8'+audioSuffix,vp9='video/webm;codecs=vp9'+audioSuffix;
  const candidates=config.codec==='vp8'?[vp8]:config.codec==='vp9'?[vp9]:config.codec==='h264'?h264:[...h264,vp8,...(config.mode==='replay'?[]:[vp9])];
  const supported=candidates.filter(m=>MediaRecorder.isTypeSupported(m));
  const bitrate=(w,h,f)=>Math.min((config.bitrateLimit??Infinity)*1000000,window.capturePolicy.bitrate(config,w,h,f));
  let fps=config.fps;
  const rank=(w,h,f)=>window.capturePolicy.codecs(supported,navigator.mediaCapabilities,{width:w,height:h,framerate:f,bitrate:bitrate(w,h,f)});
  const ranked=await rank(width,height,fps);
  const isAccelerated=option=>option.info?.supported!==false&&option.info?.powerEfficient&&option.info?.smooth;
  const accelerated=ranked.some(isAccelerated);
  if(config.softwareFPS&&!accelerated)fps=Math.min(fps,config.softwareFPS);
  if(config.mode==='replay')ranked.sort((a,b)=>{
   const priority=option=>isAccelerated(option)?0:option.mimeType.includes('vp8')?1:2;
   return priority(a)-priority(b);
  });
  screenTrack.contentHint=fps<=30?'detail':'motion';
  await screenTrack.applyConstraints({width:{ideal:width,max:width},height:{ideal:height,max:height},frameRate:{ideal:fps,max:fps},resizeMode:{ideal:'crop-and-scale'}}).catch(()=>warnings.push('Источник не принял все выбранные параметры'));
  if(cancelled)return;
  const actual=screenTrack.getSettings();let output,capturePath='direct',outputWidth=actual.width||sourceSettings.width,outputHeight=actual.height||sourceSettings.height;
  if(outputHeight<=height&&outputWidth<=width&&(!actual.frameRate||actual.frameRate<=fps+0.1)){
   output=new MediaStream([screenTrack]);
  }else{
   if(config.fallbackHeight&&!accelerated){
    fps=Math.min(fps,config.fallbackFPS);
    height=Math.min(height,config.fallbackHeight);
    width=Math.max(2,Math.round(height*aspect/2)*2);
   }
   capturePath='resize';video.srcObject=screen;await video.play();canvas.width=width;canvas.height=height;outputWidth=width;outputHeight=height;
   const ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
   if((actual.width||sourceSettings.width)>width||(actual.height||sourceSettings.height)>height){
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality=fps<=30?'high':'medium';
   }
   const period=1000/fps;
   let manualFrame,nextPaint=-Infinity,lastVideoTime=-1;
   const paint=now=>{
    if(stopping||recorder?.state==='paused'||now<nextPaint-.5)return;
    const time=video.currentTime;
    if(!video.requestVideoFrameCallback&&time===lastVideoTime)return;
    ctx.drawImage(video,0,0,width,height);manualFrame?.requestFrame();
    lastVideoTime=time;
    nextPaint=now-nextPaint>period?now+period:nextPaint+period;
   };
   output=canvas.captureStream(0);manualFrame=output.getVideoTracks()[0];
   if(typeof manualFrame?.requestFrame!=='function'){for(const track of output.getTracks())track.stop();manualFrame=null;output=canvas.captureStream(fps);}
   output.getVideoTracks()[0].contentHint=fps<=30?'detail':'motion';
   paint(performance.now());
   if(video.requestVideoFrameCallback){const next=now=>{paint(now??performance.now());if(!stopping)videoFrame=video.requestVideoFrameCallback(next);};videoFrame=video.requestVideoFrameCallback(next);}
   else draw=setInterval(()=>paint(performance.now()),period);
  }
  streams.push(output);
  let systemNode,systemTrack,systemInput,connecting=false,systemIssue='',micIssue='';
  const warn=()=>[...warnings,...[systemIssue,micIssue].filter(Boolean)];
  if(requestedAudio){
   audio=new AudioContext({sampleRate:48000});await audio.resume();
   const destination=audio.createMediaStreamDestination();
   function wire(stream,volume,microphone=false){
    const gain=audio.createGain();gain.gain.value=volume/100;
    const source=audio.createMediaStreamSource(stream);let node=source;
    if(microphone&&config.micHighPass){
     const filter=audio.createBiquadFilter();filter.type='highpass';filter.frequency.value=80;filter.Q.value=.7;
     node.connect(filter);node=filter;
    }
    node.connect(gain);node=gain;
    if(microphone&&config.micCompressor){
     const compressor=audio.createDynamicsCompressor();compressor.threshold.value=-12;compressor.knee.value=12;
     compressor.ratio.value=4;compressor.attack.value=.003;compressor.release.value=.25;
     node.connect(compressor);node=compressor;
    }
    node.connect(destination);
    return source;
   }
   function connectSystem(track){
    const isolated=new MediaStream([track]);
    const next=wire(isolated,config.systemVolume);
    systemNode?.disconnect();systemTrack?.stop();
    systemNode=next;
    systemTrack=track;systemIssue='';
   }
   async function retrySystem(){
    if(cancelled||connecting||(systemTrack&&systemTrack.readyState!=='ended'&&!systemTrack.muted))return;
    connecting=true;systemIssue='Системный звук недоступен. Переподключаем…';
    try{
     let stream,track;
     try{
      stream=await navigator.mediaDevices.getUserMedia({video:false,audio:loopback});
      track=stream.getAudioTracks()[0];
     }catch(error){if(error.name==='NotAllowedError')throw error;}
     if(!cancelled&&(!track||track.readyState==='ended')&&config.loopbackSourceId){
      for(const item of stream?.getTracks()||[])item.stop();
      const video={mandatory:{...desktopVideo.mandatory,chromeMediaSourceId:config.loopbackSourceId,maxWidth:160,maxHeight:120,maxFrameRate:1}};
      stream=await navigator.mediaDevices.getUserMedia({video,audio:loopback});
      for(const item of stream.getVideoTracks())item.stop();
      track=stream.getAudioTracks()[0];
     }
     if(cancelled||!track||track.readyState==='ended'){
      for(const item of stream?.getTracks()||[])item.stop();
      return;
     }
     connectSystem(track);
     const previous=streams.indexOf(systemInput);
     if(previous>=0)streams.splice(previous,1);
     systemInput=stream;streams.push(stream);
    }catch{}finally{
     connecting=false;
     if(!cancelled&&started!==null)api.report({audioWarnings:warn()});
    }
   }
   if(config.systemAudio){
    const track=screen.getAudioTracks().find(track=>track.readyState!=='ended');
    if(track)connectSystem(track);
    else await retrySystem();
    if(cancelled){cleanup();return;}
    audioRetry=setInterval(retrySystem,2000);
   }
   if(config.microphone){
    try{
     const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:config.echoCancellation,noiseSuppression:config.noiseSuppression,autoGainControl:config.autoGainControl},video:false});
     streams.push(mic);const micTrack=mic.getAudioTracks()[0];
     if(!micTrack)throw Error('Микрофон недоступен');
     if(config.noiseSuppression&&micTrack.getSettings().noiseSuppression===false)micIssue='Микрофон не поддерживает шумоподавление';
     wire(mic,config.micVolume,true);
    }catch{micIssue='Не удалось подключить микрофон';}
   }
   if(cancelled){cleanup();return;}
   // The mixer keeps one continuous audio track as inputs reconnect.
   streams.push(destination.stream);
   for(const track of destination.stream.getAudioTracks())output.addTrack(track);
  }
  const effectiveFPS=Math.min(fps,actual.frameRate||fps),videoBitrate=bitrate(outputWidth,outputHeight,effectiveFPS);
  let mimeType,encodingEfficiency='unknown';
  for(const option of ranked){
   const candidate=option.mimeType;
   try{
    const instance=new MediaRecorder(output,{mimeType:candidate,videoBitsPerSecond:videoBitrate,audioBitsPerSecond:config.audioBitrate*1000,videoKeyFrameIntervalDuration:config.mode==='replay'?1000:2000});
    instance.start(1000);
    recorder=instance;
    mimeType=/codecs=/i.test(instance.mimeType||'')?instance.mimeType:candidate;
    encodingEfficiency=option.info?option.info.powerEfficient?'efficient':'software':'unknown';
    break;
   }catch{}
  }
  if(!recorder)throw Error('Не удалось запустить кодек. Уменьшите разрешение или FPS');
  // MediaRecorder can refine the container and codec strings once it starts.
  let sentFormat=false;
  recorder.addEventListener('dataavailable',event=>{
   if(!event.data.size)return;queued+=event.data.size;
   if(queued>(config.mode==='replay'?24:128)*1024*1024){stop('Диск не успевает сохранять видео. Уменьшите битрейт');return;}
   queue=queue.then(async()=>{
    try{
     if(!sentFormat){
      const recordedType=event.data.type||recorder.mimeType;
      await api.format?.({mimeType:/codecs=/i.test(recordedType)?recordedType:mimeType});
      sentFormat=true;
     }
     for(let offset=0;offset<event.data.size;offset+=8*1024*1024)await api.chunk(new Uint8Array(await event.data.slice(offset,offset+8*1024*1024).arrayBuffer()));
    }finally{queued-=event.data.size;}
   });
   queue.catch(error=>stop((error.message||'Ошибка записи на диск').replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')));
  });
  recorder.addEventListener('error',event=>stop(event.error?.message||'Ошибка кодирования'));
  started=performance.now();
  const sourceFPS=screenTrack.getSettings().frameRate||null;
  api.report({status:'recording',elapsed:0,width:outputWidth,height:outputHeight,targetFPS:fps,sourceFPS,codec:mimeType,capturePath,encodingEfficiency,videoBitrate,effectiveFPS,warnings:warn()});
  if(config.mode!=='replay')metrics=setInterval(()=>{if(stopping)return;api.report({status:recorder.state==='paused'?'paused':'recording',elapsed:elapsed()});if(config.maxMinutes&&elapsed()>=config.maxMinutes*60)stop();},1000);
 }catch(error){const reason={NotAllowedError:'Запись не началась: доступ к экрану или микрофону отклонён',NotReadableError:'Источник захвата недоступен. Выберите экран или другое окно',NotFoundError:'Не найден выбранный экран или микрофон',OverconstrainedError:'Источник не поддерживает выбранные параметры. Уменьшите разрешение или FPS'}[error.name];await stop(reason||error.message||'Не удалось начать запись');}
})();
