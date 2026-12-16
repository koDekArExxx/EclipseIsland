const {test}=require('node:test');
const assert=require('node:assert/strict');
const {CaptureController}=require('../electron/capture.cjs');
const {argumentsFor}=require('../electron/mp4-export.cjs');
const policy=require('../src/capture-policy.js');

test('concurrent source requests share work and retry after failure',async()=>{
 let calls=0;
 const controller=Object.create(CaptureController.prototype);
 controller.e={BrowserWindow:{getAllWindows:()=>[]},desktopCapturer:{async getSources(){
  if(++calls===1)throw Error('busy');
  return [{id:'screen',thumbnail:{toDataURL:()=>String(calls)}}];
 }}};
 await assert.rejects(controller.sources(),/busy/);
 const [a,b]=await Promise.all([controller.sources(),controller.sources()]);
 assert.deepEqual(a,b);assert.equal(calls,2);
 assert.equal((await controller.sources())[0].thumbnail,'3');
});
test('unsupported codecs stay available as last resort only',async()=>{
 const result=await policy.codecs(['bad','good'],{encodingInfo:async({video})=>({supported:video.contentType==='good',powerEfficient:video.contentType==='bad'})},{});
 assert.equal(result[0].mimeType,'good');
 assert.equal(result.length,2);
});
test('MP4 preserves AAC when converting video',()=>{
 for(const mode of ['software','h264_nvenc','h264_amf','h264_qsv']){
  const args=argumentsFor({file:'in',audioCodec:'aac'},{},'out',mode);
  assert.equal(args[args.indexOf('-c:a')+1],'copy');
 }
});
