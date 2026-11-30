const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {Readable,Transform}=require('node:stream'),{pipeline}=require('node:stream/promises');
const components=[['engine.zip','https://github.com/alphacep/vosk-api/releases/download/v0.3.45/vosk-win64-0.3.45.zip','f1dcc9cca460630f81ea8f71794f69c80bed6556d2a4e6237b5785e1d2dff34b'],['model.zip','https://alphacephei.com/vosk/models/vosk-model-small-ru-0.22.zip','961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4']];
async function ensureVoice(directory=path.join(__dirname,'../electron/voice-assets')){
 await fs.mkdir(directory,{recursive:true});
 for(const [name,url,expected] of components){const target=path.join(directory,name);try{if(crypto.createHash('sha256').update(await fs.readFile(target)).digest('hex')===expected)continue;}catch{}
  const temporary=target+'.'+crypto.randomBytes(8).toString('hex')+'.part';try{
   console.log('Preparing offline speech component: '+name);const response=await fetch(url,{signal:AbortSignal.timeout(240000)});if(!response.ok)throw Error('Voice download HTTP '+response.status);let bytes=0;const hash=crypto.createHash('sha256'),output=require('node:fs').createWriteStream(temporary,{flags:'wx'});
   await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,encoding,done){bytes+=chunk.length;if(bytes>96*1048576)return done(Error('Voice component too large'));hash.update(chunk);done(null,chunk);}}),output);
   if(hash.digest('hex')!==expected)throw Error('Voice component checksum mismatch: '+name);await fs.rename(temporary,target);
  }finally{await fs.unlink(temporary).catch(()=>{});}
 }
}
if(require.main===module)ensureVoice().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={ensureVoice,components};
