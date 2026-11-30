const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
function fixture(t){
 const base=path.resolve(__dirname,'../test-results/tmp');fs.mkdirSync(base,{recursive:true});
 const root=fs.mkdtempSync(path.join(base,'release-source-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'scripts'));fs.copyFileSync(path.resolve(__dirname,'../scripts/check-release-source.cjs'),path.join(root,'scripts/check-release-source.cjs'));
 fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({version:'1.1.2'}));
 fs.writeFileSync(path.join(root,'package-lock.json'),JSON.stringify({version:'1.1.2',packages:{'':{version:'1.1.2'}}}));
 for(const file of ['electron/voice.cjs','native/VoiceHost.cs','native/VoicePhrases.cs','src/voice-commands.js','electron/lyrics.cjs','electron/crosshair.cjs','src/app.js','electron/preload.cjs']){
  fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});fs.writeFileSync(path.join(root,file),'voicePage voiceMicrophone voice:devices voice:retry');
 }
 return {root,run:(version='1.1.2')=>spawnSync(process.execPath,['scripts/check-release-source.cjs'],{cwd:root,env:{...process.env,RELEASE_VERSION:version},encoding:'utf8'})};
}
test('release preflight accepts matching source and rejects publishing it under another number',t=>{
 const f=fixture(t);assert.equal(f.run().status,0);const result=f.run('1.1.3');assert.notEqual(result.status,0);assert.match(result.stderr,/version must match/);
 fs.writeFileSync(path.join(f.root,'package-lock.json'),JSON.stringify({version:'1.0.8',packages:{'':{version:'1.0.8'}}}));assert.notEqual(f.run().status,0);
});
test('release preflight rejects missing voice source and a stale preload',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.root,'electron/preload.cjs'),'old preload');assert.match(f.run().stderr,/Voice IPC is missing/);
 fs.unlinkSync(path.join(f.root,'electron/voice.cjs'));assert.match(f.run().stderr,/source is missing/);
});
