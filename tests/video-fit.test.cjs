const {test}=require('node:test'),assert=require('node:assert/strict');
const {shouldFill}=require('../src/video-fit.js');
test('auto fill removes small letterbox margins on either axis',()=>{
 assert.equal(shouldFill('auto',1920,1080,1000,565),true);
 assert.equal(shouldFill('auto',1920,1080,1000,600),true);
 assert.equal(shouldFill('auto',1920,1080,1000,530),true);
});
test('auto mode preserves the entire frame on substantial aspect mismatch or missing metadata',()=>{
 assert.equal(shouldFill('auto',1920,1080,1000,750),false);
 assert.equal(shouldFill('auto',1080,1920,1920,1080),false);
 assert.equal(shouldFill('auto',0,0,1000,600),false);
 assert.equal(shouldFill('auto',1920,1080,0,0),false);
});
test('explicit fit and fill override auto without altering source dimensions',()=>{
 assert.equal(shouldFill('fill',1080,1920,1920,1080),true);
 assert.equal(shouldFill('contain',1920,1080,1920,1080),false);
});
