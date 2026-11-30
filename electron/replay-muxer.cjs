const {spawn}=require('node:child_process'),readline=require('node:readline'),path=require('node:path'),fs=require('node:fs/promises'),crypto=require('node:crypto'),os=require('node:os');
// Continuous encoded input -> independently indexed segments, without decoding
// frames or periodically stopping/recreating MediaRecorder.
class ReplayMuxer{
 constructor(binary,root,onSegment,{spawnProcess=spawn}={}){
  this.root=root;this.onSegment=onSegment;this.prefix='segment-'+crypto.randomBytes(8).toString('hex')+'-';this.writes=Promise.resolve();this.seen=new Set();this.error='';this.bytes=0;
  const args=['-hide_banner','-nostdin','-v','error','-n','-fflags','+genpts','-probesize','2097152','-analyzeduration','1000000','-i','pipe:0','-map','0:v:0','-map','0:a:0?','-c','copy','-f','segment','-segment_format','matroska','-segment_time','1','-reset_timestamps','1','-segment_list','pipe:1','-segment_list_type','csv','-segment_list_size','1',this.prefix+'%09d.mkv'];
  this.child=spawnProcess(binary,args,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe'],shell:false});
  try{if(this.child.pid)os.setPriority(this.child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
  this.child.stderr.on('data',chunk=>{this.error=(this.error+String(chunk)).slice(-1800);});
  this.child.stdin.on('error',()=>{});
  this.reader=readline.createInterface({input:this.child.stdout});this.reader.on('line',line=>{
   const match=/^"?(segment-[a-f0-9]+-\d+\.mkv)"?,(-?[\d.]+),(-?[\d.]+)$/.exec(line.trim());if(!match||!match[1].startsWith(this.prefix)||this.seen.has(match[1]))return;
   const start=Number(match[2]),end=Number(match[3]);if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return;this.seen.add(match[1]);if(this.seen.size>32)this.seen.delete(this.seen.values().next().value);
   this.writes=this.writes.then(async()=>{const file=path.join(root,match[1]),stat=await fs.stat(file);if(!stat.size)throw Error('Пустой фрагмент повтора');await this.onSegment({file,name:match[1],duration:end-start,bytes:stat.size,start,end});});this.writes.catch(()=>{});
  });
  this.done=new Promise((resolve,reject)=>{this.child.once('error',reject);this.child.once('close',code=>{this.closed=true;this.reader.close();this.writes.then(()=>code===0?resolve():reject(Error('Не удалось завершить буфер повтора: '+this.error.slice(-500))),reject);});});this.done.catch(()=>{});
 }
 async append(bytes){if(this.closed||this.ending)throw Error('Буфер повтора закрыт');if(!(bytes instanceof Uint8Array)||bytes.byteLength>8*1048576)throw Error('Некорректный блок буфера');this.bytes+=bytes.byteLength;await new Promise((resolve,reject)=>this.child.stdin.write(Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength),error=>error?reject(error):resolve()));}
 async finish(){if(!this.bytes){this.ending=true;this.child.kill();await this.done.catch(()=>{});return;}if(!this.ending){this.ending=true;this.child.stdin.end();this.timer=setTimeout(()=>this.child.kill(),12000);this.timer.unref?.();}try{await this.done;}finally{clearTimeout(this.timer);}}
 abort(){clearTimeout(this.timer);this.child.kill();}
}
module.exports={ReplayMuxer};
