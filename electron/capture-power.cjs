// Stop capture when the interactive desktop is unavailable. An enabled replay
// can be restored after the last restriction clears. Recording requires Start.
class CapturePower{
 constructor(power,{restricted,stopRecording,suspendReplay,resumeReplay,onError=()=>{},probeInput,watchCapture=()=>false}){
  Object.assign(this,{power,restricted,stopRecording,suspendReplay,resumeReplay,onError,probeInput,watchCapture});
  this.reasons=new Set();
  this.queue=Promise.resolve();
  this.handlers=new Map();
  this.accessibleChecks=0;
  for(const [event,reason,blocked] of [['lock-screen','lock',true],['unlock-screen','lock',false],['suspend','sleep',true],['resume','sleep',false]]){
   const handler=()=>this.change(reason,blocked);
   this.handlers.set(event,handler);
   power.on(event,handler);
  }
  if(probeInput)this.scheduleProbe();
 }
 scheduleProbe(){
  if(this.closed)return;
  this.probeTimer=setTimeout(async()=>{
   try{await this.checkInputDesktop();}catch{}finally{this.scheduleProbe();}
  },250);
  this.probeTimer.unref?.();
 }
 async checkInputDesktop(){
  if(!this.probeInput||(!this.watchCapture()&&!this.reasons.has('desktop')))return;
  const accessible=await this.probeInput();
  if(this.closed)return;
  if(!accessible){
   this.accessibleChecks=0;
   this.change('desktop',true);
  }else if(this.reasons.has('desktop')&&++this.accessibleChecks>=2){
   this.change('desktop',false);
  }
 }
 change(reason,blocked){
  if(this.closed)return;
  if(blocked){
   if(this.reasons.has(reason))return;
   const alreadyBlocked=this.reasons.size>0;
   this.reasons.add(reason);
   if(alreadyBlocked)return;
   this.restricted(true);
   this.queue=this.queue.catch(this.onError).then(()=>Promise.allSettled([this.stopRecording(),this.suspendReplay()])).then(results=>{
    for(const result of results)if(result.status==='rejected')this.onError(result.reason);
   });
  }else{
   if(!this.reasons.delete(reason))return;
   this.queue=this.queue.catch(this.onError).then(async()=>{
    if(this.closed||this.reasons.size)return;
    this.restricted(false);
    await this.resumeReplay();
   });
  }
  this.queue.catch(this.onError);
 }
 dispose(){
  this.closed=true;
  clearTimeout(this.probeTimer);
  for(const [event,handler] of this.handlers)this.power.removeListener(event,handler);
  this.handlers.clear();
 }
}
module.exports={CapturePower};
