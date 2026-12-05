const {spawn}=require('node:child_process');
const readline=require('node:readline');
const path=require('node:path');
const os=require('node:os');

class HardwareStats {
  read(){
    if(process.platform!=='win32')return {};
    clearTimeout(this.idle);
    this.idle=setTimeout(()=>this.stop(),6000);
    this.idle.unref();
    if(!this.child&&Date.now()>=(this.retryAt||0))this.start();
    return Date.now()-(this.at||0)<7000?this.data??{}:{};
  }

  start(){
    const script=path.join(__dirname,'system-hardware.ps1').replace('app.asar'+path.sep,'app.asar.unpacked'+path.sep);
    const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    const child=spawn(powershell,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-ParentId',String(process.pid)],{windowsHide:true,stdio:['ignore','pipe','ignore']});
    this.child=child;
    try{if(child.pid)os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
    const lines=readline.createInterface({input:child.stdout});
    lines.on('line',line=>{
      if(this.child!==child)return;
      try{this.data=JSON.parse(line);this.at=Date.now();}catch{}
    });
    const close=()=>{
      lines.close();
      if(this.child!==child)return;
      this.child=null;this.retryAt=Date.now()+5000;
    };
    child.once('error',close);
    child.once('close',close);
  }

  stop(){
    clearTimeout(this.idle);
    const child=this.child;
    this.child=null;this.data=null;this.at=0;
    child?.kill();
  }
}

module.exports={HardwareStats};
