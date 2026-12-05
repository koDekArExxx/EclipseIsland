const {spawn}=require('node:child_process');
const readline=require('node:readline');
const {existsSync}=require('node:fs');
const path=require('node:path');
const os=require('node:os');

function csvFields(line){
  return (line.replace(/^\uFEFF/,'').match(/(?:^|,)(?:"(?:[^"]|"")*"|[^,]*)/g)||[])
    .map(field=>field.replace(/^,/,'').replace(/^"(.*)"$/,'$1').replace(/""/g,'"'));
}

class PresentSamples {
  constructor(pid){this.pid=pid;this.chains=new Map();}
  accept(line,now){
    const fields=csvFields(line);
    if(fields[0]==='Application'){
      this.header=['ProcessID','SwapChainAddress','MsBetweenPresents'].map(key=>fields.indexOf(key));
      return;
    }
    if(!this.header||this.header.includes(-1))return;
    const [pidIndex,chainIndex,timeIndex]=this.header;
    if(Number(fields[pidIndex])!==this.pid)return;
    const frameMs=Number(fields[timeIndex]),chain=fields[chainIndex];
    if(!chain||!Number.isFinite(frameMs)||frameMs<=0||frameMs>1000)return;
    if(!this.chains.has(chain)){
      if(this.chains.size>=16)this.chains.delete(this.chains.keys().next().value);
      this.chains.set(chain,[]);
    }
    const frames=this.chains.get(chain);
    frames.push({now,frameMs});
    if(frames.length>1500)frames.shift();
  }
  read(now){
    let best=[];
    for(const [chain,frames] of this.chains){
      const live=frames.filter(frame=>now-frame.now<=1250);
      if(!live.length)this.chains.delete(chain);
      else this.chains.set(chain,live);
      if(live.length>best.length)best=live;
    }
    if(best.length<2)return null;
    return Math.round(1000*best.length/best.reduce((total,frame)=>total+frame.frameMs,0));
  }
}

class GameFps {
  constructor({spawnProcess=spawn,now=Date.now,binary,platform=process.platform}={}){
    this.spawnProcess=spawnProcess;this.now=now;
    this.binary=binary??path.join(__dirname,'presentmon','PresentMon-2.3.1-'+process.arch+'.exe').replace('app.asar'+path.sep,'app.asar.unpacked'+path.sep);
    this.available=platform==='win32'&&existsSync(this.binary);
    this.session='EclipseIsland-FPS';
  }

  setPid(pid){
    if(pid===this.pid)return;
    this.pid=pid;
    this.stopChild();
    this.retryAt=0;this.status=this.available?'waiting':'unavailable';
  }

  read(pid){
    this.setPid(pid);
    if(!this.available||!pid)return {fps:null,fpsStatus:pid?'unavailable':'no-window'};
    if(!this.child&&!this.cleaning&&this.now()>=(this.retryAt||0))this.start(pid);
    const fps=this.samples?.read(this.now())??null;
    return {fps,fpsStatus:fps===null?this.status:'active'};
  }

  start(pid){
    const child=this.spawnProcess(this.binary,[
      '--process_id',String(pid),'--output_stdout','--no_console_stats','--v1_metrics',
      '--no_track_display','--no_track_gpu','--no_track_input','--session_name',this.session,
      '--stop_existing_session','--terminate_on_proc_exit'
    ],{windowsHide:true,stdio:['ignore','pipe','pipe']});
    this.child=child;this.samples=new PresentSamples(pid);this.status='waiting';
    try{if(child.pid)os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
    const lines=readline.createInterface({input:child.stdout});
    lines.on('line',line=>{
      if(this.child===child)this.samples.accept(line,this.now());
    });
    let errors='';
    child.stderr.on('data',data=>{errors=(errors+String(data)).slice(-1600);});
    const close=()=>{
      lines.close();
      if(this.child!==child)return;
      this.child=null;this.samples=null;this.retryAt=this.now()+5000;
      this.status=/access.denied|elevat|privileg|log users/i.test(errors)?'permission':'unavailable';
    };
    child.once('error',close);
    child.once('close',close);
  }

  stopChild(){
    const child=this.child;
    this.child=null;this.samples=null;
    if(!child)return;
    // Terminate only our own named ETW session. Killing the process alone can leave it behind.
    const stop=this.spawnProcess(this.binary,['--session_name',this.session,'--terminate_existing_session'],{windowsHide:true,stdio:'ignore'});
    this.cleaning=stop;
    const complete=()=>{
      clearTimeout(timer);
      if(child.exitCode===null)child.kill();
      if(this.cleaning===stop)this.cleaning=null;
    };
    const timer=setTimeout(()=>{stop.kill();complete();},1500);
    timer.unref();
    stop.once('error',complete);
    stop.once('close',complete);
  }
  stop(){this.setPid(0);}
}

module.exports={GameFps,PresentSamples};
