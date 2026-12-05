const {spawn}=require('node:child_process');
const readline=require('node:readline');
const {win32}=require('node:path');
const {mediaWorker}=require('./media-worker.cjs');

function processKey(value){
  if(typeof value!=='string'||value.length>1024||/[\x00-\x1f]/.test(value)||!(/^(?:[a-z]:[\\/]|\\\\)/i).test(value)||win32.extname(value).toLowerCase()!=='.exe')return '';
  return win32.normalize(value).toLowerCase();
}

class ForegroundMonitor {
  constructor(onChange){
    this.onChange=onChange;
    this.rules=new Set();
    this.active='';
    this.hidden=false;
  }
  refresh(){
    const hidden=this.rules.has(this.active);
    if(hidden===this.hidden)return;
    this.hidden=hidden;
    this.onChange();
  }
  configure(paths){
    this.rules=new Set(paths.map(processKey).filter(Boolean));
    if(!this.rules.size){this.stop();this.refresh();return;}
    this.refresh();
    if(process.platform==='win32'&&!this.child&&!this.retry)this.start();
  }
  start(){
    const worker=mediaWorker();
    if(worker.backend!=='native')return;
    const child=spawn(worker.executable,['-ForegroundMonitor',String(process.pid)],{windowsHide:true,stdio:['ignore','pipe','ignore']});
    this.child=child;
    const lines=readline.createInterface({input:child.stdout});
    lines.on('line',line=>{
      if(this.child!==child)return;
      try{this.active=processKey(JSON.parse(line).path);this.refresh();}catch{}
    });
    const close=()=>{
      if(this.child!==child)return;
      this.child=null;this.active='';lines.close();this.refresh();
      if(this.rules.size){this.retry=setTimeout(()=>{this.retry=null;this.start();},2000);this.retry.unref();}
    };
    child.once('error',close);child.once('close',close);
  }
  stop(){
    clearTimeout(this.retry);this.retry=null;
    const child=this.child;this.child=null;this.active='';
    child?.kill();
  }
}
module.exports={ForegroundMonitor,processKey};
