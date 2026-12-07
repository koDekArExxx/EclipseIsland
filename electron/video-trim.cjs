const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {verifyEncoder}=require('./mp4-export.cjs');
function selection(value,duration){
 const {start,end,mode='copy',destination='copy'}=value||{};
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(start)||!Number.isFinite(end)||start<0||Math.min(end,duration)-start<.099999||end>duration+.1||!['copy','exact'].includes(mode)||!['copy','choose','replace'].includes(destination))throw Error('Выберите корректный отрезок (не меньше 0,1 с)');
 return {start,end:Math.min(end,duration),mode,destination};
}
function run(binary,args,onProgress=()=>{},length=1,allowFailure=false){return new Promise((resolve,reject)=>{
 const child=spawn(binary,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],shell:false});
 try{os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
 let stderr='',pending='';child.stderr.setEncoding('utf8');child.stdout.setEncoding('utf8');
 child.stderr.on('data',data=>{stderr=(stderr+data).slice(-16000);});
 child.stdout.on('data',data=>{pending+=data;const lines=pending.split(/\r?\n/);pending=lines.pop().slice(-1024);for(const line of lines){const match=/^out_time_us=(\d+)$/.exec(line);if(match)onProgress(Math.min(98,Math.max(0,Number(match[1])/10000/length)));}});
 child.once('error',reject);child.once('close',code=>code===0||allowFailure?resolve(stderr):reject(Error('Не удалось обрезать видео: '+(stderr.trim().slice(-700)||'код '+code))));
});}
async function probe(binary,file){
 const text=await run(binary,['-hide_banner','-nostdin','-protocol_whitelist','file,pipe','-i',file],undefined,1,true);
 const match=/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
 const duration=match?Number(match[1])*3600+Number(match[2])*60+Number(match[3]):0;
 if(!/Stream #.*Video:/i.test(text))throw Error('В файле нет читаемого видеопотока');
 return duration;
}
function trimArgs(file,output,range){
 const {start,end,mode}=range,webm=path.extname(file).toLowerCase()==='.webm',threads=String(Math.max(1,Math.min(4,(os.availableParallelism?.()||4)-1)));
 return ['-hide_banner','-nostdin','-v','error','-y','-protocol_whitelist','file,pipe','-ss',String(start),'-i',file,'-t',String(end-start),'-map','0:v:0','-map','0:a?',...(mode==='copy'?['-c','copy']:webm?['-c:v','libvpx-vp9','-crf','18','-b:v','0','-deadline','good','-cpu-used','5','-threads',threads,'-c:a','libopus','-b:a','192k']:['-c:v','libx264','-preset','veryfast','-crf','17','-threads',threads,'-pix_fmt','yuv420p','-c:a','aac','-b:a','256k']),...(webm?[]:['-movflags','+faststart']),'-progress','pipe:1','-nostats','-f',webm?'webm':'mp4',output];
}
async function availableName(file){const ext=path.extname(file),base=file.slice(0,-ext.length);for(let n=1;n<10000;n++){const candidate=base+' - фрагмент'+(n>1?' ('+n+')':'')+ext;try{await fs.lstat(candidate);}catch(e){if(e.code==='ENOENT')return candidate;throw e;}}throw Error('Выберите другое имя файла');}
async function installNew(temp,target){
 try{await fs.link(temp,target);return;}catch(e){if(!['EPERM','ENOTSUP','ENOSYS','EXDEV','EOPNOTSUPP'].includes(e.code))throw e;}
 // Reserve the name exclusively, then copy only into our own reservation.
 const handle=await fs.open(target,'wx');await handle.close();try{await fs.copyFile(temp,target);}catch(e){await fs.unlink(target).catch(()=>{});throw e;}
}
async function replaceFile(temp,target){for(let i=0;;i++){try{await fs.rename(temp,target);return;}catch(e){if(i>=9||!['EPERM','EACCES','EBUSY'].includes(e.code))throw e;await new Promise(r=>setTimeout(r,150));}}}
async function trimVideo(entry,request,target,onProgress=()=>{},options={}){
 const binary=options.binary||await verifyEncoder();const original=await fs.stat(entry.file);
 const actual=await probe(binary,entry.file);const range=selection(request,actual||entry.duration);
 const replacing=range.destination==='replace',ext=path.extname(entry.file).toLowerCase();
 if(!['.mp4','.webm'].includes(ext)||path.extname(target).toLowerCase()!==ext||!path.isAbsolute(target))throw Error('Сохраните видео в исходном формате');
 if(!replacing&&path.resolve(target).toLowerCase()===path.resolve(entry.file).toLowerCase())throw Error('Для замены используйте «Заменить оригинал»');
 if(replacing&&target!==entry.file)throw Error('Некорректный путь замены');
 const temp=path.join(path.dirname(target),'.eclipse-trim-'+crypto.randomUUID()+'.part');
 const handle=await fs.open(temp,'wx');await handle.close();
 try{
  await run(binary,trimArgs(entry.file,temp,range),onProgress,range.end-range.start);
  const stat=await fs.stat(temp),duration=await probe(binary,temp);if(stat.size<32||duration<=0)throw Error('Получился пустой фрагмент. Выберите более длинный отрезок или точную обрезку.');
  if(replacing){const now=await fs.stat(entry.file);if(now.size!==original.size||now.mtimeMs!==original.mtimeMs)throw Error('Исходный файл изменился. Обрезка отменена.');await replaceFile(temp,target);}else await installNew(temp,target);
  return {...entry,id:replacing?entry.id:crypto.randomBytes(16).toString('hex'),file:target,name:path.basename(target),duration,bytes:stat.size,createdAt:replacing?entry.createdAt:Date.now(),interrupted:false,indexedDuration:true,edited:true,revision:Date.now(),...(range.mode==='exact'?{videoCodec:ext==='.mp4'?'h264':'other',audioCodec:ext==='.mp4'?'aac':'opus'}:{})};
 }catch(error){if(error.code==='EEXIST')throw Error('Файл с таким именем уже существует. Выберите другое имя.');if(error.code==='ENOSPC')throw Error('Недостаточно места на диске. Оригинал не изменён.');if(['EACCES','EPERM','EBUSY'].includes(error.code))throw Error('Нет доступа к файлу. Закройте его в других программах и попробуйте снова.');throw error;}finally{await fs.unlink(temp).catch(()=>{});}
}
module.exports={selection,trimArgs,trimVideo,availableName,probe};
