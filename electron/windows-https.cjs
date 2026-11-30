const {spawn}=require('node:child_process'),path=require('node:path');
function createWindowsFetch({spawnProcess=spawn,platform=process.platform}={}){
 const queue=[];let active=0;
 function pump(){while(active<2&&queue.length){const job=queue.shift();job.signal?.removeEventListener('abort',job.cancelQueued);if(job.signal?.aborted){job.reject(job.signal.reason);continue;}active++;run(job).then(job.resolve,job.reject).finally(()=>{active--;pump();});}}
 function run({url,options,signal}){return new Promise((resolve,reject)=>{
  let child,output='',done=false;const finish=(error,response)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);child?.kill();error?reject(error):resolve(response);};
  const abort=()=>finish(signal.reason||Error('Aborted'));const timer=setTimeout(()=>finish(Error('System HTTPS timeout')),10000);timer.unref?.();
  try{
   const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
   const script=path.join(__dirname,'windows-https.ps1').replace('app.asar'+path.sep,'app.asar.unpacked'+path.sep);
   child=spawnProcess(exe,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script],{windowsHide:true,shell:false,stdio:['pipe','pipe','ignore']});
   child.once('error',error=>finish(error));child.stdin.on('error',error=>finish(error));
   child.stdout.on('data',chunk=>{output+=chunk.toString();if(output.length>12000000)finish(Error('System HTTPS response too large'));});
   child.once('close',()=>{if(done)return;try{const p=JSON.parse(output.replace(/^\uFEFF/,'').trim());if(!p.ok||!Number.isInteger(p.status)||p.status<200||p.status>599||typeof p.body!=='string'||!/^[A-Za-z0-9+/=]*$/.test(p.body)){const error=Error('System HTTPS failed');error.code=String(p.error||'InvalidResponse').slice(0,100);throw error;}const body=Buffer.from(p.body,'base64');if(body.length>8388608)throw Error('System HTTPS body too large');finish(null,new Response([204,205,304].includes(p.status)?null:body,{status:p.status,headers:p.headers||{}}));}catch(error){finish(error);}});
   signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();return;}
   const headers=new Headers(options.headers),safe={};for(const key of ['User-Agent','Accept'])if(headers.has(key))safe[key]=headers.get(key);
   child.stdin.end(JSON.stringify({url,headers:safe})+'\n');
  }catch(error){finish(error);}
 });}
 return (url,options={})=>{
  if(options.method&&options.method.toUpperCase()!=='GET')return Promise.reject(Error('System HTTPS supports GET only'));
  if(platform!=='win32')return Promise.reject(Error('System HTTPS requires Windows'));
  let parsed;try{parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.href.length>4096)throw Error('Invalid HTTPS URL');}catch(error){return Promise.reject(error);}
  return new Promise((resolve,reject)=>{const job={url:parsed.href,options,signal:options.signal,resolve,reject};job.cancelQueued=()=>{const index=queue.indexOf(job);if(index>=0){queue.splice(index,1);reject(options.signal.reason||Error('Aborted'));}};options.signal?.addEventListener('abort',job.cancelQueued,{once:true});queue.push(job);pump();});
 };
}
module.exports={createWindowsFetch};
