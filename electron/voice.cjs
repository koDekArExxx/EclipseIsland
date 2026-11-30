const {spawn}=require('node:child_process'),path=require('node:path'),readline=require('node:readline'),os=require('node:os');
const {mediaWorker}=require('./media-worker.cjs');
const {actions:COMMANDS}=require('../src/voice-commands.js');
function voiceCommand(text){if(typeof text!=='string'||text.length>100)return null;const value=text.toLowerCase().replace(/ё/g,'е').replace(/[,.!?]/g,' ').trim().replace(/\s+/g,' ');const match=/^(?:эклипс|еклипс|э клипс) (.+)$/.exec(value);return match?COMMANDS[match[1]]||null:null;}
class VoiceControl{
 constructor(directory,onUpdate,execute,{platform=process.platform,arch=process.arch,spawnProcess=spawn,worker=mediaWorker,now=Date.now}={}){Object.assign(this,{directory,onUpdate,execute,platform,arch,spawnProcess,worker,now});this.state={status:'off'};this.generation=0;this.actions=Promise.resolve();this.queued=0;}
 snapshot(){return {...this.state,supported:this.platform==='win32'&&this.arch==='x64'};}
 publish(patch){this.state={...this.state,...patch};this.onUpdate(this.snapshot());}
 configure(enabled,microphone=this.microphone||'default'){
  const selected=typeof microphone==='string'&&microphone.length>0&&microphone.length<=1024&&!/[\x00-\x1f]/.test(microphone)?microphone:'default';
  const changed=selected!==this.microphone;this.microphone=selected;
  if(!enabled){this.enabled=false;this.stopChild();this.publish({status:'off',error:null,progress:null});return;}
  if(this.enabled&&this.child&&!changed)return;this.enabled=true;this.stopChild();const generation=this.generation;
  if(!this.snapshot().supported){this.publish({status:'error',error:'Голосовые команды доступны в Windows x64'});return;}
  const worker=this.worker();if(worker.backend!=='native'){this.publish({status:'error',error:'Замените нативный модуль из архива'});return;}
  this.publish({status:'preparing',error:null,actionError:null,progress:0,level:0,signal:false,gain:1,lastCommand:null,recognition:null,recognitionReason:null,heardCommand:null});let child;
  try{child=this.spawnProcess(worker.executable,['-VoiceOnly','-VoiceDirectory',path.join(this.directory,'voice-components'),'-VoiceAssets',path.join(__dirname.replace('app.asar','app.asar.unpacked'),'voice-assets'),'-VoiceMicrophone',this.microphone],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1'}});try{if(child.pid)os.setPriority(child.pid,os.constants.priority.PRIORITY_NORMAL);}catch{}}catch{this.publish({status:'error',error:'Не удалось запустить распознавание'});return;}
  this.child=child;child.stdin.on('error',()=>{});child.stderr.on('data',()=>{});const failed=()=>{if(this.child!==child)return;this.stopChild();this.publish({status:'error',error:'Распознавание остановилось. Выключите и включите его ещё раз.'});};child.once('error',failed);child.once('exit',failed);
  this.reader=readline.createInterface({input:child.stdout});this.reader.on('line',line=>{
   if(this.child!==child||line.length>2000)return;let packet;try{packet=JSON.parse(line);}catch{return;}
   if(packet.type==='voice-state'){
    if(packet.status==='error'){this.stopChild();this.publish({status:'error',error:/selected device unavailable/i.test(packet.message||'')?'Выбранный микрофон отключён. Подключите его или выберите другой.':/Microphone/i.test(packet.message||'')?'Микрофон недоступен. Проверьте устройство и доступ к микрофону в Windows.':'Не удалось подготовить распознавание. Проверьте соединение и свободное место.'});return;}
    if(['downloading','preparing','loading','listening'].includes(packet.status))this.publish({status:packet.status,progress:Number.isFinite(packet.progress)?Math.max(0,Math.min(100,packet.progress)):null,error:null,...(typeof packet.microphone==='string'?{microphone:packet.microphone.slice(0,200)}:{})});
   }else if(packet.type==='voice-level'&&this.state.status==='listening'&&Number.isFinite(packet.level)){this.publish({level:Math.max(0,Math.min(100,Math.round(packet.level))),signal:packet.signal===true,gain:Number.isFinite(packet.gain)?Math.max(1,Math.min(128,packet.gain)):1});
   }else if(packet.type==='voice-feedback'&&this.state.status==='listening'&&['unrecognized','uncertain'].includes(packet.status)){this.publish({recognition:packet.status,recognitionReason:['wake','command','verification'].includes(packet.reason)?packet.reason:null,heardCommand:voiceCommand(packet.command)?packet.command:null});
   }else if(packet.type==='voice-command'&&this.state.status==='listening')this.accept(packet.text,generation);
  });
 }
 async devices(refresh=false){
  if(!this.snapshot().supported)return {ok:false,items:[],error:'Микрофоны доступны в Windows x64'};
  if(this.deviceQuery)return this.deviceQuery;if(this.deviceCache&&!refresh)return this.deviceCache;
  const worker=this.worker();if(worker.backend!=='native')return {ok:false,items:[],error:'Замените нативный модуль из архива'};
  this.deviceQuery=new Promise(resolve=>{
   let child,timer,output='',settled=false;const done=value=>{if(settled)return;settled=true;clearTimeout(timer);if(this.deviceChild===child)this.deviceChild=null;if(value.ok)this.deviceCache=value;resolve(value);};
   try{child=this.spawnProcess(worker.executable,['-VoiceDevices'],{windowsHide:true,stdio:['ignore','pipe','pipe']});this.deviceChild=child;}catch{return done({ok:false,items:[],error:'Не удалось получить список микрофонов'});}
   timer=setTimeout(()=>{child.kill();done({ok:false,items:[],error:'Список микрофонов не ответил. Нажмите «Обновить список».'});},8000);timer.unref?.();child.stderr.on('data',()=>{});
   child.stdout.on('data',bytes=>{output+=String(bytes);if(output.length>131072){child.kill();done({ok:false,items:[],error:'Некорректный список микрофонов'});}});
   child.once('error',()=>done({ok:false,items:[],error:'Не удалось получить список микрофонов'}));
   child.once('close',code=>{try{if(code!==0)throw Error();const packet=JSON.parse(output.trim());if(packet.type!=='voice-devices'||packet.error||!Array.isArray(packet.items))throw Error();const items=packet.items.slice(0,128).filter(x=>typeof x.id==='string'&&x.id.length>0&&x.id.length<=1024&&!/[\x00-\x1f]/.test(x.id)&&typeof x.name==='string').map(x=>({id:x.id,name:x.name.slice(0,200)}));done({ok:true,items});}catch{done({ok:false,items:[],error:'Не удалось получить список микрофонов'});}});
  });try{return await this.deviceQuery;}finally{this.deviceQuery=null;}
 }
 accept(text,generation=this.generation){
  const action=voiceCommand(text),now=this.now();if(!this.enabled||generation!==this.generation||!action||this.queued>=2||(action===this.lastAction&&now-this.lastAt<1200))return;
  this.lastAction=action;this.lastAt=now;this.queued++;this.publish({recognition:'recognized',recognitionReason:null,heardCommand:text,actionError:null});
  this.actions=this.actions.catch(()=>{}).then(async()=>{if(!this.enabled||generation!==this.generation)return;try{const result=await this.execute(action);if(this.enabled&&generation===this.generation)this.publish({lastCommand:text,recognition:result?.ok===false?'action-error':'executed',actionError:result?.ok===false?result.error||'Команда недоступна':null});}catch(error){if(this.enabled&&generation===this.generation)this.publish({lastCommand:text,recognition:'action-error',actionError:error.message||'Команда не выполнена'});}}).finally(()=>this.queued--);
 }
 restart(){if(!this.enabled)return this.snapshot();this.stopChild();this.configure(true);return this.snapshot();}
 stopChild(){this.generation++;const child=this.child;this.child=null;this.reader?.close();this.reader=null;if(child){child.stdin.end();const timer=setTimeout(()=>child.kill(),1500);timer.unref?.();child.once('exit',()=>clearTimeout(timer));child.unref?.();}}
 stop(){this.enabled=false;this.stopChild();this.deviceChild?.kill();}
}
module.exports={VoiceControl,voiceCommand};
