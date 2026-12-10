'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {scan,sourceIdentity}=require('./check-bundle.cjs');
const root=path.resolve(__dirname,'../../cashback-frontend');
const temporary=process.env.B02_TEST_TEMP;
assert.ok(temporary&&(process.platform!=='win32'||/^D:[\\/]/i.test(temporary)),'explicit synthetic directory (D: on Windows) required');
// A denied filesystem operation must never masquerade as a security rejection.
const writableProbe=fs.mkdtempSync(path.join(temporary,'bundle-test-admission-'));
fs.rmSync(writableProbe,{recursive:true});
const fixture=process.env.STAGING_BUNDLE_TEST_FIXTURE;
assert.ok(fixture,'real, locally built staging fixture required');
const entry=JSON.parse(fs.readFileSync(path.join(fixture,'.vite/manifest.json'),'utf8'))['index.html'].file;
const reviewed=fs.readFileSync(path.join(fixture,entry),'utf8');
const originalRouter=fs.readFileSync(path.join(root,'node_modules/react-router/dist/development/chunk-Z7SQORRT.mjs'),'utf8');
function check(files,sourceRoot=root){
 const dir=fs.mkdtempSync(path.join(temporary,'bundle-context-'));
 try{for(const [name,text]of Object.entries(files))fs.writeFileSync(path.join(dir,name),text);return scan(dir,sourceRoot);}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
}
test('mandatory real staging artifact is accepted by the strict checker',()=>assert.equal(scan(fixture,root),true));

test('original pinned Router loopback contexts are refused despite source approval',()=>assert.throws(()=>check({'original-router.js':originalRouter}),/STAGING_LOOPBACK_URL_IN_BUNDLE/));
test('both reviewed constructor bases retain their exact pinned contexts',()=>{
 assert.equal(check({'arbitrary-name.js':reviewed}),true);
 const source=fs.readFileSync(path.join(root,'node_modules/react-router/dist/development/chunk-Z7SQORRT.mjs'),'utf8');
 assert.match(source,/function createBrowserURLImpl\(windowImpl, to, isAbsolute = false\)/);
 assert.match(source,/var DEFAULT_NAVIGATION_URL = new URL\("http:\/\/localhost"\)/);
 sourceIdentity(root);
});
test('same-origin operational endpoints remain allowed',()=>assert.equal(check({'app.js':'fetch("/api/auth/profile")'}),true));

test('symbolic artifact entry is refused before reading content',()=>{
 const original=fs.readdirSync;
 fs.readdirSync=function(dir,options){if(dir==='synthetic-symlink-directory')return [{name:'link.js',isSymbolicLink:()=>true}];return original.call(this,dir,options);};
 try{assert.throws(()=>scan('synthetic-symlink-directory',root),/STAGING_SYMLINK_REFUSED/);}finally{fs.readdirSync=original;}
});
test('pinned Router bases are parsing/validation values, never generated network destinations',()=>{
 sourceIdentity(root);
 const source=fs.readFileSync(path.join(root,'node_modules/react-router/dist/development/chunk-Z7SQORRT.mjs'),'utf8');
 const parser=require(path.join(root,'node_modules/@babel/parser'));
 const nodes=parser.parse(source,{sourceType:'module'}).program.body;
 const names=['createBrowserURLImpl','createPath','invariant','getNavigatorCurrentUrl','isSameOrigin','isExplicitUrl','validateNavigationTarget','validateDocumentNavigationTarget'];
 const code=names.map(name=>{const node=nodes.find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);assert.ok(node,name);return source.slice(node.start,node.end);});
 for(const name of ['ABSOLUTE_URL_REGEX','PROTOCOL_RELATIVE_URL_REGEX','DEFAULT_NAVIGATION_URL']){
  const node=nodes.find(n=>n.type==='VariableDeclaration'&&n.declarations.some(d=>d.id.name===name));assert.ok(node,name);code.push(source.slice(node.start,node.end));
 }
 const vm=require('node:vm'),context=vm.createContext({URL});
 vm.runInContext(code.join('\n'),context,{timeout:1000});
 const win={location:{origin:'https://staging.example.test',href:'https://staging.example.test/current'}};
 assert.equal(context.createBrowserURLImpl(win,'/api').origin,'https://staging.example.test');
 assert.equal(context.createBrowserURLImpl(win,'//other.example.test/path').origin,'https://staging.example.test');
 assert.equal(context.createBrowserURLImpl({location:{origin:'null',href:'file:///fixture/index.html'}},'child').protocol,'file:');
 // The null/custom-navigator fallbacks are NOT universally safe endpoints.
 // Their existence is why both application composition and all consumers are pinned.
 assert.equal(context.createBrowserURLImpl(undefined,'/api').origin,'http://localhost');
 const navigator={createURL:()=>new URL('https://staging.example.test/'),createHref:()=>'/'};
 assert.equal(context.getNavigatorCurrentUrl(navigator).origin,'https://staging.example.test');
 assert.equal(context.getNavigatorCurrentUrl({createHref:()=>'/'}).origin,'http://localhost');
 assert.equal(context.validateNavigationTarget('/a','/a',context.getNavigatorCurrentUrl(navigator),'reject'),undefined);
 assert.throws(()=>context.validateNavigationTarget('http://localhost/api','http://localhost/api',context.getNavigatorCurrentUrl(navigator),'reject'),/External navigation/);
 assert.equal(context.validateDocumentNavigationTarget('/relative'),undefined);
 assert.equal(context.validateDocumentNavigationTarget('https://staging.example.test/path'),undefined);
 assert.equal(context.fetch,undefined);assert.equal(context.XMLHttpRequest,undefined);
});
const negative={
 'localhost API endpoint':'fetch("http://localhost:3001/auth/profile")',
 'localhost application configuration':'const API="http://localhost:3001";',
 'unreviewed vendor context':'function vendor(){return new URL("http://localhost")}',
 'forged Router function name':'function createBrowserURLImpl(){return new URL("http://localhost")}',
 'extra unconfirmed literal':reviewed+';const base="http://localhost";',
 'modified Router context':originalRouter.replace('http://localhost','http://localhost:3001'),
 'dangerous downstream use':reviewed+';fetch(new URL("/api", "http://localhost"));',
 'loopback network destination':'new WebSocket("http://127.0.0.1:8080/socket")',
 'XHR destination':'const x=new XMLHttpRequest();x.open("GET","http://localhost/api");',
 'EventSource destination':'new EventSource("http://localhost/events")',
 'navigation destination':'location.assign("http://localhost/path")',
 'redirect destination':'location.href="http://127.0.0.1/"',
 'resource loading':'image.src="http://localhost/image.png"',
 'HTTPS loopback':'fetch("https://localhost/api")',
 '127 loopback':'fetch("https://127.0.0.1:3001/api")',
 'case variant loopback':'fetch("HTTP://LOCALHOST/api")',
};
for(const [name,text]of Object.entries(negative))test('refuses '+name,()=>assert.throws(()=>check({'index-Cbi8Zno8.js':text}),/STAGING_LOOPBACK_URL_IN_BUNDLE/));
test('approved artifact cannot hide a forbidden URL in another file',()=>assert.throws(()=>check({'main.js':reviewed,'config.json':'{"api":"http://localhost/api"}'}),/STAGING_LOOPBACK_URL_IN_BUNDLE/));
test('forged source map attribution never grants an exception',()=>assert.throws(()=>check({'main.js':'fetch("http://localhost/api")','main.js.map':JSON.stringify({sources:['react-router'],sourcesContent:[reviewed]})}),/STAGING_(LOOPBACK_URL_IN_BUNDLE|SOURCEMAP_REFUSED)/));

test('source map alongside a clean artifact is refused',()=>assert.throws(()=>check({'main.js':reviewed,'main.js.map':'{}'}),/STAGING_SOURCEMAP_REFUSED/));
test('missing mandatory source evidence is rejected',()=>assert.throws(()=>check({'main.js':reviewed},path.join(temporary,'nonexistent-source-root'))));
test('unconfirmed Router version and changed source are rejected',()=>{
 const fake=fs.mkdtempSync(path.join(temporary,'router-identity-'));
 try{
  const router=path.join(fake,'node_modules/react-router');fs.mkdirSync(router,{recursive:true});
  fs.writeFileSync(path.join(fake,'package.json'),JSON.stringify({dependencies:{'react-router':'7.18.7'}}));
  fs.writeFileSync(path.join(router,'package.json'),JSON.stringify({version:'7.18.6'}));
  assert.throws(()=>check({'main.js':reviewed},fake),/IDENTITY/);
  fs.writeFileSync(path.join(router,'package.json'),JSON.stringify({version:'7.18.7'}));
  fs.mkdirSync(path.join(router,'dist/development'),{recursive:true});
  fs.writeFileSync(path.join(router,'dist/development/chunk-Z7SQORRT.mjs'),'// altered source');
  assert.throws(()=>check({'main.js':reviewed},fake),/IDENTITY/);
 }finally{fs.rmSync(fake,{recursive:true,force:true});}
});
