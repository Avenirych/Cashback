
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {transformRouter,stagingRouterPlugin}=require('./staging-router.cjs');
const root=path.resolve(__dirname,'..'),id=path.join(root,'node_modules/react-router/dist/development/chunk-Z7SQORRT.mjs'),source=fs.readFileSync(id,'utf8');
const options={id,root,version:'7.18.7'};
test('exact source admission transforms four contexts in memory',()=>{const out=transformRouter(source,options).code;assert(!out.includes('DEFAULT_NAVIGATION_URL'));assert(out.includes('STAGING_ROUTER_WINDOW_REQUIRED'));assert.equal(fs.readFileSync(id,'utf8'),source);});
test('unknown version and module identity refuse adaptation',()=>{assert.throws(()=>transformRouter(source,{...options,version:'7.18.6'}),/VERSION/);assert.throws(()=>transformRouter(source,{...options,id:id+'.other'}),/MODULE/);});
test('changed, missing, added contexts and repeated transform fail closed',()=>{for(const s of [source+'\n',source.replace('let base = "http://localhost";',''),source+'\nvar DEFAULT_NAVIGATION_URL = null;',transformRouter(source,options).code])assert.throws(()=>transformRouter(s,options),/SOURCE/);});
test('Windows and Linux canonical module paths admit identical source',()=>{for(const r of ['C:\\fixture','/fixture']){const i=r+'/node_modules/react-router/dist/development/chunk-Z7SQORRT.mjs';assert.equal(transformRouter(source,{id:i,root:r,version:'7.18.7'}).code,transformRouter(source,options).code);}});
test('staging build only activation leaves ordinary production and serve unchanged',()=>{for(const args of [{staging:'false',command:'build'},{staging:undefined,command:'build'},{staging:'true',command:'serve'}])assert.equal(stagingRouterPlugin({root,...args}),null);});
test('missing and duplicate transform counts are rejected',()=>{const p=stagingRouterPlugin({root,staging:'true',command:'build'});assert.throws(()=>p.buildEnd(),/COUNT/);assert.equal(p.transform(source,id+'.other'),null);p.transform(source,id);p.buildEnd();assert.throws(()=>p.transform(source,id),/DUPLICATE/);});
test('transformed browser history retains push replace back forward and encoding',()=>{
 const parser=require('@babel/parser'),names=['createBrowserHistory','getUrlBasedHistory','createBrowserURLImpl','createLocation','isLocation','getHistoryState','createPath','parsePath','createKey','invariant'];
 function exercise(code){
  const nodes=parser.parse(code,{sourceType:'module'}).program.body,selected=names.map(name=>{const n=nodes.find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);assert(n,name);return code.slice(n.start,n.end);});
  const listeners=new Map(),entries=[{url:new URL('https://staging.example.test/start'),state:null}];let position=0;
  const win={get location(){return entries[position].url;},addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k)};
  win.history={get state(){return entries[position].state;},replaceState(s,_,u){entries[position]={state:s,url:u===undefined?win.location:new URL(u,win.location)};},pushState(s,_,u){entries.splice(position+1);entries.push({state:s,url:new URL(u,win.location)});position++;},go(n){position+=n;listeners.get('popstate')?.();}};
  const c=vm.createContext({URL,DOMException,document:{defaultView:win}});vm.runInContext('const PopStateEventType="popstate";const PROTOCOL_RELATIVE_URL_REGEX=/^[\\\\/]{2}/;\n'+selected.join('\n'),c,{timeout:1000});
  const h=c.createBrowserHistory(),receipts=[];h.listen(e=>receipts.push(e.location.pathname));h.push('/a?q=1#h');h.replace('/b');h.go(-1);h.go(1);
  return {href:win.location.href,receipts,encoded:JSON.stringify(h.encodeLocation('/space here?q=1#h'))};
 }
 assert.deepEqual(exercise(transformRouter(source,options).code),exercise(source));
});

test('154 differential URL and guarded navigation sink cases',()=>{

const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),src=fs.readFileSync(path.join(root,'node_modules/react-router/dist/development/chunk-Z7SQORRT.mjs'),'utf8');
const parser=require(require.resolve('@babel/parser',{paths:[root]})),nodes=parser.parse(src,{sourceType:'module'}).program.body;
const names=['createBrowserURLImpl','getNavigatorCurrentUrl','isSameOrigin','isExplicitUrl','validateDocumentNavigationTarget','validateNavigationTarget','createPath','invariant'];
let parts=[];
for(const name of names){const n=nodes.find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);assert(n,name);parts.push(src.slice(n.start,n.end));}
for(const name of ['ABSOLUTE_URL_REGEX','PROTOCOL_RELATIVE_URL_REGEX','DEFAULT_NAVIGATION_URL']){const n=nodes.find(n=>n.type==='VariableDeclaration'&&n.declarations.some(d=>d.id.name===name));assert(n,name);parts.unshift(src.slice(n.start,n.end));}
const patches=[
['  let base = "http://localhost";\n  if (windowImpl) {\n    base = windowImpl.location.origin !== "null" ? windowImpl.location.origin : windowImpl.location.href;\n  }',
'  invariant(windowImpl && windowImpl.location, "STAGING_ROUTER_WINDOW_REQUIRED");\n  let base = windowImpl.location.origin !== "null" ? windowImpl.location.origin : windowImpl.location.href;'],
['var DEFAULT_NAVIGATION_URL = new URL("http://localhost");',''],
['  try {\n    return new URL(navigator.createHref("/"), DEFAULT_NAVIGATION_URL);\n  } catch {\n    return DEFAULT_NAVIGATION_URL;\n  }','  throw new Error("STAGING_ROUTER_NAVIGATOR_REQUIRED");'],
['    target = new URL(destination, DEFAULT_NAVIGATION_URL);\n  } catch {\n    return;\n  }',
'    if (/^[\\\\/]{2}/.test(normalized)) {\n      invariant(typeof window !== "undefined" && window.location && window.location.href, "STAGING_ROUTER_WINDOW_REQUIRED");\n      target = new URL(destination, window.location.href);\n    } else {\n      target = new URL(destination);\n    }\n  } catch {\n    throw new Error("External navigation is not allowed");\n  }']
];
const expectedSource=patches.reduce((s,[a,b])=>s.replace(a,b),src);
assert.equal(require('./staging-router.cjs').transformRouter(src,{id:path.join(root,'node_modules/react-router/dist/development/chunk-Z7SQORRT.mjs'),root,version:'7.18.7'}).code,expectedSource);
let original=parts.join('\n'),candidate=original;
for(const [a,b]of patches){assert.equal(candidate.split(a).length-1,1);candidate=candidate.replace(a,b);}
function ctx(code,win){const c=vm.createContext({URL,window:win});vm.runInContext(code,c,{timeout:1000});return c;}
let cases=0,differences=[];const win={location:{origin:'https://staging.example.test',href:'https://staging.example.test/current'}};
for(const origin of ['https://staging.example.test','http://staging.example.test']){
 const w={location:{origin,href:origin+'/current'}},a=ctx(original,w),b=ctx(candidate,w);
 const inputs=['/relative','child','../up','?q=1','#hash','/a?q=1#h','https://staging.example.test/a','https://external.example/a','//other.example/a','//staging.example.test/a','http:','http:?x','https:','https://[invalid','http://host:bad','http://[::1',' \thttp:\r\n','\\\\other.example\\a','/\\other.example/a','\t//other.example/a','http://','javascript:alert(1)','data:text/plain,x','mailto:a@example.test','https:\\\\external.example\\a'];
 for(const input of inputs){
  function result(c,kind){let sinks=0;try{if(kind==='document')c.validateDocumentNavigationTarget(input);else c.validateNavigationTarget(input,input,new URL(origin+'/current'),'reject');sinks++;return {allowed:true,sinks};}catch{return {allowed:false,sinks};}}
  for(const kind of ['document','navigation']){
   cases++;const old=result(a,kind),next=result(b,kind);
   if(JSON.stringify(old)!==JSON.stringify(next)){
    if(kind==='document'&&old.allowed&&!next.allowed&&/^[a-z][a-z0-9+.-]*:/i.test(input.replace(/[\t\n\r]/g,'').trimStart()))differences.push({input,kind,category:'A',sinkPrevented:next.sinks===0});
    else throw Error('CATEGORY_C '+JSON.stringify({input,kind,old,next}));
   }
  }
  cases++;function url(c){try{return c.createBrowserURLImpl(w,input).href;}catch{return 'THROW';}}
  assert.equal(url(a),url(b),'browser URL '+input);
 }
 cases++;assert.equal(b.getNavigatorCurrentUrl({createURL:()=>new URL(origin+'/')}).href,origin+'/');
}
for(const kind of ['window','navigator']){cases++;let threw=false;try{const c=ctx(candidate,undefined);if(kind==='window')c.createBrowserURLImpl(undefined,'/a');else c.getNavigatorCurrentUrl({createHref:()=>'/'});}catch{threw=true;}assert(threw);differences.push({kind,category:'B'});}
assert.equal(cases,154);assert(differences.every(d=>['A','B'].includes(d.category)));assert(differences.filter(d=>d.category==='A').every(d=>d.sinkPrevented));

});
