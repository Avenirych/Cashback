'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {RequestBudget,canceledInterception}=require('./browser-qualification-budget.cjs');
const origin='http://127.0.0.1:45001';
const create=()=>new RequestBudget({origin,paths:['/src/index.tsx','/search-index.json'],documents:['/','/forum']});
const resource=(document=1)=>({url:origin+'/src/index.tsx?v=abc',method:'GET',type:'Script',document});
test('finite formula counts all HTTP methods and HMR handshakes',()=>{
 const b=create();assert.equal(b.httpCeiling,26);assert.equal(b.ceiling,28);
 for(let document=1;document<=2;document++){
  b.observe({url:origin+(document===1?'/':'/forum'),method:'GET',type:'Document',document});
  for(const file of ['/src/index.tsx','/search-index.json'])for(let i=0;i<2;i++)b.observe({url:origin+file,method:'GET',type:'Script',document});
  for(const api of ['/forum/reviews','/forum/topics'])for(const method of ['GET','OPTIONS'])for(let i=0;i<2;i++)b.observe({url:'https://synthetic-api.invalid'+api,method,type:'Fetch',document});
  b.websocket(origin.replace('http:','ws:')+'/');
 }
 assert.equal(b.http+b.sockets,28);
 assert.throws(()=>b.observe(resource()),/CEILING/);assert.equal(b.http,27);
});
test('request loops fail before the overall ceiling and failure is sticky',()=>{
 const b=create();b.observe(resource());b.observe(resource());assert.throws(()=>b.observe(resource()),/REPEAT/);
 assert.throws(()=>b.observe(resource(2)),/REPEAT/);assert.equal(b.http,4);
});
test('different query strings cannot evade same-path repeat accounting',()=>{
 const b=create();b.observe(resource());b.observe({...resource(),url:origin+'/src/index.tsx?v=def'});
 assert.throws(()=>b.observe({...resource(),url:origin+'/src/index.tsx?v=ghi'}),/REPEAT/);
});
for(const [name,change,code]of [
 ['external destination',{url:'https://production.example.test/src/index.tsx'},'DESTINATION'],
 ['localhost alias',{url:'http://localhost:45001/src/index.tsx'},'DESTINATION'],
 ['credentials',{url:'http://user:synthetic@127.0.0.1:45001/src/index.tsx'},'CREDENTIALS'],
 ['unknown module',{url:origin+'/src/unknown.tsx'},'NAMESPACE'],
 ['unknown query',{url:origin+'/src/index.tsx?t=123'},'QUERY'],
 ['mutation',{method:'POST'},'NAMESPACE'],
 ['extra navigation',{document:3},'DOCUMENT_BOUND'],
 ['oversize URL',{url:origin+'/'+'a'.repeat(4096)},'URL'],
])test('rejects '+name,()=>assert.throws(()=>create().observe({...resource(),...change}),new RegExp(code)));
test('redirect/reload document loops are not authorized by a known URL',()=>{
 const b=create(),doc={url:origin+'/',method:'GET',type:'Document',document:1};b.observe(doc);
 assert.throws(()=>b.observe(doc),/DOCUMENT_SEQUENCE/);
 assert.throws(()=>create().observe({...doc,url:origin+'/forum'}),/DOCUMENT_SEQUENCE/);
});
test('external and excess WebSockets fail closed',()=>{
 assert.throws(()=>create().websocket('ws://localhost:45001/'),/DESTINATION/);
 const b=create();b.websocket(origin.replace('http:','ws:')+'/');b.websocket(origin.replace('http:','ws:')+'/');
 assert.throws(()=>b.websocket(origin.replace('http:','ws:')+'/'),/CEILING/);
});
test('unbounded preflight domains are rejected',()=>{
 assert.throws(()=>new RequestBudget({origin,paths:Array.from({length:513},(_,i)=>'/'+i),documents:['/']}),/DOMAIN/);
 assert.throws(()=>new RequestBudget({origin,paths:['/a'],documents:Array(8).fill('/')}),/DOMAIN/);
});
test('only an exact invalid-interception error paired with its canceled Network receipt is expected',()=>{
 const e={code:-32602,message:'Invalid InterceptionId.'},r={canceled:true,errorText:'net::ERR_ABORTED'};
 assert.equal(canceledInterception(e,r),true);
 for(const receipt of [undefined,{}, {...r,canceled:false},{...r,errorText:'net::ERR_FAILED'}])assert.equal(canceledInterception(e,receipt),false);
 assert.equal(canceledInterception({...e,code:-1},r),false);
});
