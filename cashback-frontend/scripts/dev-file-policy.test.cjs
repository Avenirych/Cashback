'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {filePolicyStatus}=require('./dev-file-policy.cjs');
test('resolved Vite policy rejects private names, backend paths and malformed encodings before fallback',async()=>{
 const {resolveConfig,isFileServingAllowed}=await import(pathToFileURL(require.resolve('vite')).href);
 const root=path.resolve(__dirname,'..');
 const config=await resolveConfig({root,configFile:path.join(root,'vite.config.mjs'),configLoader:'native'},'serve');
 const allowed=file=>isFileServingAllowed(config,file);
 for(const name of ['fixture.key','.env.synthetic','nested/private.pem','.git/config'])assert.equal(filePolicyStatus('/'+name,root,allowed),403,name);
 assert.equal(filePolicyStatus('/@fs/'+path.resolve(root,'../src/main.ts').split(path.sep).join('/'),root,allowed),403);
 assert.equal(filePolicyStatus('/src/index.tsx',root,allowed),null);
 assert.equal(filePolicyStatus('/api/auth/profile',root,allowed),null);
 assert.equal(filePolicyStatus('/%E0%A4%A',root,allowed),400);
 assert.equal(filePolicyStatus('/%00file',root,allowed),400);
 assert.equal(filePolicyStatus('/%2e%2e%2f../private.txt',root,allowed),403);
});
