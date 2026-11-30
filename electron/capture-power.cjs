// Stop and finalize capture before sleep/lock; only an enabled replay buffer is
// restored on return. Never resume a screen recording without a new Start.
class CapturePower{
 constructor(power,{restricted,stopRecording,suspendReplay,resumeReplay,onError=()=>{}}){Object.assign(this,{power,restricted,stopRecording,suspendReplay,resumeReplay,onError});this.reasons=new Set();this.queue=Promise.resolve();this.handlers=new Map();for(const [event,reason,blocked]of [['lock-screen','lock',true],['unlock-screen','lock',false],['suspend','sleep',true],['resume','sleep',false]]){const fn=()=>this.change(reason,blocked);this.handlers.set(event,fn);power.on(event,fn);}}
 change(reason,blocked){if(this.closed)return;if(blocked){if(this.reasons.has(reason))return;this.reasons.add(reason);this.restricted(true);this.queue=this.queue.catch(this.onError).then(()=>Promise.allSettled([this.stopRecording(),this.suspendReplay()])).then(results=>{for(const result of results)if(result.status==='rejected')this.onError(result.reason);});}else{if(!this.reasons.delete(reason))return;this.queue=this.queue.catch(this.onError).then(async()=>{if(this.closed||this.reasons.size)return;this.restricted(false);await this.resumeReplay();});}this.queue.catch(this.onError);}
 dispose(){this.closed=true;for(const [event,fn]of this.handlers)this.power.removeListener(event,fn);this.handlers.clear();}
}
module.exports={CapturePower};
