// A seek acknowledgement precedes the player's next timeline report. Hold the
// requested position briefly instead of snapping back to pre-command packets.
export class SeekState {
 constructor(now=Date.now){this.now=now;this.pending=null;this.serial=0;}
 begin(media,seconds){const id=++this.serial;this.pending={id,trackKey:media.trackKey,seconds:Math.min(media.duration||604800,Math.max(0,seconds)),at:this.now(),playing:media.playing,accepted:false};return id;}
 settle(id,ok){if(this.pending?.id!==id)return;if(!ok)this.pending=null;else this.pending.accepted=true;}
 accept(previous,patch){const p=this.pending;if(!p)return patch;
  if(patch.active===false||patch.available===false||patch.trackKey!==undefined&&patch.trackKey!==p.trackKey){this.pending=null;return patch;}
  if(typeof patch.playing==='boolean'&&patch.playing!==p.playing){p.seconds=this.position(previous);p.at=this.now();p.playing=patch.playing;}
  if(Number.isFinite(patch.position)){
   const expected=this.position(previous),close=Math.abs(patch.position-expected)<=1.5;
   if(this.now()-p.at>2500||close&&p.accepted){this.pending=null;return patch;}
   const next={...patch};delete next.position;return next;
  }return patch;
 }
 position(media){const p=this.pending;if(p&&p.trackKey===media.trackKey&&this.now()-p.at<2500)return Math.min(media.duration||604800,p.seconds+(p.playing?(this.now()-p.at)/1000:0));if(p)this.pending=null;return null;}
 reset(){this.pending=null;}
}
