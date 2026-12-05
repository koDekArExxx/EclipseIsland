const fs=require('node:fs/promises');
const path=require('node:path');
const readline=require('node:readline');
const {spawn}=require('node:child_process');

class WindowsScreenshotFrame{
 constructor(screen,nativeImage,scratchDirectory){
  Object.assign(this,{screen,nativeImage,scratchDirectory});
  this.queue=Promise.resolve();
 }
 warm(){
  if(!this.worker)this.worker=this.start().catch(error=>{this.worker=null;throw error;});
  return this.worker;
 }
 async start(){
  await fs.mkdir(this.scratchDirectory,{recursive:true});
  const directory=await fs.mkdtemp(path.join(this.scratchDirectory,'screenshot-'));
  if(this.closed){await fs.rm(directory,{recursive:true,force:true});throw Error('Захват экрана завершён');}
  const file=path.join(directory,'frame.bgra');
  const script=path.join(__dirname,'screenshot-frame.ps1').replace('app.asar'+path.sep,'app.asar.unpacked'+path.sep);
  const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const child=spawn(executable,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-OutputFile',file],{windowsHide:true,stdio:['pipe','pipe','ignore']});
  this.child=child;
  const lines=readline.createInterface({input:child.stdout});
  lines.on('line',line=>{if(this.child===child)this.reply?.(line.trim());});
  lines.on('error',()=>child.kill());
  const fail=()=>{
   if(this.child===child){this.child=null;this.worker=null;this.reply?.('ERROR');}
  };
  child.on('error',fail);
  child.stdin.on('error',()=>child.kill());
  child.once('close',()=>{fail();lines.close();fs.rm(directory,{recursive:true,force:true}).catch(()=>{});});
  await this.request(child,['READY']);
  return {child,file};
 }
 request(child,expected,command){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{this.reply=null;child.kill();reject(Error('Захват экрана не ответил'));},10000);
   this.reply=line=>{
    clearTimeout(timer);this.reply=null;
    if(expected.includes(line))resolve(line);else{child.kill();reject(Error('Не удалось получить изображение выбранного экрана'));}
   };
   if(command)child.stdin.write(command+'\n');
  });
 }
 run(task){
  const next=this.queue.then(async()=>{
   if(this.closed)throw Error('Захват экрана завершён');
   return task(await this.warm());
  });
  this.queue=next.catch(()=>{});
  return next;
 }
 probeInputDesktop(){
  return this.run(async({child})=>(await this.request(child,['ACCESSIBLE','BLOCKED'],'PROBE'))==='ACCESSIBLE');
 }
 capture(display,showCursor){
  const {x,y,width,height}=this.screen.dipToScreenRect(null,display.bounds);
  return this.run(async({child,file})=>{
   await this.request(child,['OK'],[x,y,width,height,Number(showCursor)].join(' '));
   const pixels=await fs.readFile(file);
   if(pixels.length!==width*height*4)throw Error('Получен неполный кадр экрана');
   return this.nativeImage.createFromBitmap(pixels,{width,height,scaleFactor:1});
  });
 }
 close(){
  this.closed=true;
  this.child?.kill();
 }
}

module.exports={WindowsScreenshotFrame};
