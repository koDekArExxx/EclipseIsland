const {spawn}=require('node:child_process'),readline=require('node:readline');
const {mediaWorker}=require('./media-worker.cjs');
// One short-lived native process per scroll session, no Spotify/SMTC dependency.
class SystemVolume{
 constructor({platform=process.platform,spawnProcess=spawn,worker=mediaWorker,idleMs=8000}={}){Object.assign(this,{platform,spawnProcess,worker,idleMs});this.sequence=0;this.queue=[];this.closed=false;}
 adjust(delta){
  if(this.closed||this.platform!=='win32')return Promise.resolve({ok:false,error:'Общая громкость доступна в Windows'});
  if(!Number.isInteger(delta)||!delta||Math.abs(delta)>20)return Promise.resolve({ok:false,error:'Некорректное изменение громкости'});
  if(this.queue.length>=32)return Promise.resolve({ok:false,error:'Слишком много команд громкости'});
  clearTimeout(this.idleTimer);return new Promise(resolve=>{this.queue.push({delta,resolve});this.drain();});
 }
 start(){
  if(this.child)return true;const worker=this.worker();if(worker.backend!=='native')return false;
  let child;try{child=this.spawnProcess(worker.executable,['-VolumeOnly'],{windowsHide:true,stdio:['pipe','pipe','pipe']});}catch{return false;}
  this.child=child;const fail=()=>{if(this.child===child)this.disconnect('Не удалось изменить громкость Windows');};
  child.once('error',fail);child.once('exit',fail);child.stdin.on('error',fail);child.stderr.on('data',()=>{});
  this.reader=readline.createInterface({input:child.stdout});this.reader.on('line',line=>{
   if(this.child!==child||line.length>1024)return;let packet;try{packet=JSON.parse(line);}catch{return;}
   if(packet.id!==this.pending?.id)return;const value=packet.result;
   const result=value?.ok&&Number.isInteger(value.level)&&value.level>=0&&value.level<=100?{ok:true,level:value.level,muted:!!value.muted}:{ok:false,error:'Не удалось изменить громкость. Проверьте устройство вывода.'};
   clearTimeout(this.requestTimer);const pending=this.pending;this.pending=null;pending.entries.forEach(entry=>entry.resolve(result));this.drain();
  });return true;
 }
 drain(){
  if(this.pending||this.closed)return;
  if(!this.queue.length){this.idleTimer=setTimeout(()=>this.disconnect(),this.idleMs);this.idleTimer.unref?.();return;}
  if(!this.start()){this.disconnect('Нет нативного модуля громкости. Замените electron/native из архива.');return;}
  // Coalesce already queued input, without reapplying a timed-out change.
  const entries=[];let delta=0;
  while(this.queue.length&&Math.abs(delta+this.queue[0].delta)<=20){const next=this.queue.shift();entries.push(next);delta+=next.delta;}
  if(!delta){entries.forEach(entry=>entry.resolve({ok:true,unchanged:true}));this.drain();return;}
  const id=++this.sequence;this.pending={id,entries};this.requestTimer=setTimeout(()=>this.disconnect('Звуковое устройство не ответило'),5000);this.requestTimer.unref?.();
  try{this.child.stdin.write(JSON.stringify({id,delta})+'\n');}catch{this.disconnect('Не удалось передать команду громкости');}
 }
 disconnect(error='Служба громкости остановлена'){
  clearTimeout(this.idleTimer);clearTimeout(this.requestTimer);const child=this.child;this.child=null;this.reader?.close();this.reader=null;
  const entries=[...(this.pending?.entries||[]),...this.queue];this.pending=null;this.queue=[];entries.forEach(entry=>entry.resolve({ok:false,error}));
  child?.kill();
 }
 stop(){this.closed=true;this.disconnect();}
}
module.exports={SystemVolume};
