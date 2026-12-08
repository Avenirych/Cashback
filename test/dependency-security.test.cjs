'use strict';
// Explicit job scopes: each CI job installs only its own dependency tree.
// All HTTP/WS traffic stays on an owned ephemeral IPv4 loopback listener.
// No application import, database, SMTP, Docker, shell or subprocess calls.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const zlib=require('node:zlib');
const vm=require('node:vm');
const os=require('node:os');
const {once}=require('node:events');
const {createRequire}=require('node:module');
const project=path.resolve(__dirname,'..');
const scope=process.env.CASHBACK_DEPENDENCY_TEST_SCOPE;
assert(['backend','frontend','bonus-api'].includes(scope),'EXPLICIT_DEPENDENCY_TEST_SCOPE_REQUIRED');
const base=scope==='backend'?project:path.join(project,'cashback-frontend',scope==='bonus-api'?'bonus-api':'');
const dep=createRequire(path.join(base,'package.json'));
const options={timeout:5000,concurrency:false};

async function listener(t,handler,configure=()=>{}){
  const server=http.createServer(handler),sockets=new Set();
  server.on('connection',socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));});
  t.after(async()=>{
    for(const socket of sockets)socket.destroy();
    server.closeAllConnections();
    if(server.listening)await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
  });
  configure(server);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const address=server.address();
  assert.equal(address.address,'127.0.0.1');assert(address.port>0);
  return address.port;
}
function request(port,url,body=Buffer.alloc(0),headers={}){
  return new Promise((resolve,reject)=>{
    const req=http.request({host:'127.0.0.1',port,path:url,method:body.length?'POST':'GET',agent:false,
      headers:{...headers,'content-length':body.length}},res=>{
      const chunks=[];let bytes=0;
      res.on('data',chunk=>{bytes+=chunk.length;if(bytes>8192){res.destroy(new Error('FIXTURE_RESPONSE_LIMIT'));return;}chunks.push(chunk);});
      res.once('error',reject);
      res.once('end',()=>resolve({status:res.statusCode,text:Buffer.concat(chunks).toString('utf8')}));
    });
    req.setTimeout(2000,()=>req.destroy(new Error('FIXTURE_REQUEST_TIMEOUT')));
    req.once('error',reject);req.end(body);
  });
}

if(scope==='frontend')test('frontend: retired CRA request parsers have no compressed-body entry point',options,()=>{
  const lock=dep('./package-lock.json');
  for(const name of ['react-scripts','webpack-dev-server','webpack-dev-middleware','express','body-parser']){
    assert(!Object.keys(lock.packages).some(p=>p.endsWith('/node_modules/'+name)||p==='node_modules/'+name),name+' must remain absent');
  }
});
else test(scope+': compressed JSON and trailing compressed bytes do not kill the server',options,async t=>{
  const express=dep('express'),parser=dep('body-parser'),app=express();
  app.use(parser.json({limit:'1kb'}));
  app.post('/fixture',(req,res)=>res.json({echo:req.body}));
  app.get('/alive',(_req,res)=>res.json({alive:true}));
  app.use((_error,_req,res,_next)=>res.status(400).json({error:'invalid fixture body'}));
  const port=await listener(t,app),payload={message:'synthetic-only'};
  const compressed=zlib.gzipSync(Buffer.from(JSON.stringify(payload)));
  const headers={'content-type':'application/json','content-encoding':'gzip'};
  const valid=await request(port,'/fixture',compressed,headers);
  assert.equal(valid.status,200);assert.deepEqual(JSON.parse(valid.text),{echo:payload});
  const trailing=await request(port,'/fixture',Buffer.concat([compressed,Buffer.from('trailing-invalid-frame')]),headers);
  assert([200,400].includes(trailing.status));
  if(trailing.status===200)assert.deepEqual(JSON.parse(trailing.text),{echo:payload});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(JSON.parse((await request(port,'/alive')).text),{alive:true});
});

if(scope!=='bonus-api')test(scope+': Windows batch parsing escapes arbitrary batch arguments without spawning',options,()=>{
  const file=dep.resolve('cross-spawn/lib/parse'),local=createRequire(file),module={exports:{}};
  const command='C:\\synthetic-fixture\\outside-node-modules.cmd';
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{
    module,exports:module.exports,process:{platform:'win32',env:{comspec:'C:\\Windows\\System32\\cmd.exe'}},
    require:name=>name==='path'?path.win32:name==='./util/resolveCommand'?()=>command:
      name==='./util/readShebang'?()=>null:local(name),
  },{filename:file,timeout:1000});
  const argument='" & echo SYNTHETIC_MARKER & rem " %FIXTURE% !FIXTURE!';
  const parsed=module.exports(command,[argument],{}),escape=local('./util/escape');
  assert.equal(parsed.command,'C:\\Windows\\System32\\cmd.exe');
  assert(parsed.args.includes('/e:on'));assert(parsed.args.includes('/v:off'));
  assert(parsed.args.at(-1).includes(escape.batchArgument(argument)));
  assert.equal(parsed.options.windowsVerbatimArguments,true);
  assert.equal(parsed.original.args[0],argument);
});

if(scope==='backend'){
  test('backend: package-manager internals cannot resolve from the application dependency tree',options,()=>{
    const manifest=dep('./package.json'),lock=dep('./package-lock.json');
    for(const field of ['dependencies','devDependencies','optionalDependencies']){
      assert.equal(manifest[field]?.npm,undefined,'npm CLI must remain external to the application');
    }
    for(const name of ['npm','tar']){
      assert(!Object.keys(lock.packages).some(p=>p==='node_modules/'+name||p.endsWith('/node_modules/'+name)),name+' dependency chain must remain absent');
      assert.throws(()=>dep.resolve(name),{code:'MODULE_NOT_FOUND'});
      assert(!fs.existsSync(path.join(base,'node_modules',name)),'stale installed '+name+' must not produce a false PASS');
    }
    assert.equal(manifest.scripts.test,'node --experimental-vm-modules ./node_modules/jest/bin/jest.js');
    assert.equal(manifest.scripts.build,'nest build');
  });
  test('backend: external-editor retains tmp API and cleanup without launching an editor',options,t=>{
    const parent=fs.realpathSync(os.tmpdir());
    const scratch=fs.mkdtempSync(path.join(parent,'cashback-dependency-editor-'));
    t.after(()=>{
      assert.equal(path.dirname(scratch),parent);
      assert(path.basename(scratch).startsWith('cashback-dependency-editor-'));
      assert(!fs.lstatSync(scratch).isSymbolicLink());
      fs.rmSync(scratch,{recursive:true});
    });
    const editorRequire=createRequire(dep.resolve('external-editor/package.json'));
    const tmp=editorRequire('tmp'),{ExternalEditor}=dep('external-editor');
    assert.throws(()=>tmp.tmpNameSync({tmpdir:scratch,prefix:'../escape'}));
    for(const option of ['prefix','postfix','template']){
      assert.throws(()=>tmp.tmpNameSync({tmpdir:scratch,[option]:['../synthetic-escape-XXXXXX']}),{
        name:'Error',message:option+' option must be a string, got "object".',
      });
    }
    const editor=new ExternalEditor('synthetic',{tmpdir:scratch,prefix:'fixture-',postfix:'.txt'});
    assert.equal(path.dirname(editor.tempFile),scratch);
    assert.equal(fs.readFileSync(editor.tempFile,'utf8'),'synthetic');
    fs.writeFileSync(editor.tempFile,'synthetic updated');editor.readTemporaryFile();
    assert.equal(editor.text,'synthetic updated');
    editor.cleanup();assert(!fs.existsSync(editor.tempFile));
  });
  test('backend: multer memory upload preserves limits without persistent files',options,async t=>{
    const app=dep('express')(),multer=dep('multer');
    app.post('/upload',multer({storage:multer.memoryStorage(),limits:{fileSize:1024,files:1}}).single('file'),
      (req,res)=>res.json({name:req.file.originalname,text:req.file.buffer.toString('utf8')}));
    app.use((error,_req,res,_next)=>res.status(error.code==='LIMIT_FILE_SIZE'?413:400).json({error:'upload rejected'}));
    const port=await listener(t,app),boundary='synthetic-boundary';
    const body=text=>Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="file"; filename="fixture.txt"\r\nContent-Type: text/plain\r\n\r\n'+text+'\r\n--'+boundary+'--\r\n');
    const headers={'content-type':'multipart/form-data; boundary='+boundary};
    const valid=await request(port,'/upload',body('synthetic'),headers);
    assert.equal(valid.status,200);assert.deepEqual(JSON.parse(valid.text),{name:'fixture.txt',text:'synthetic'});
    assert.equal((await request(port,'/upload',body('x'.repeat(2048)),headers)).status,413);
  });
  test('backend: Handlebars escapes strings and refuses malformed AST before code emission',options,()=>{
    const handlebars=dep('handlebars');
    assert.equal(handlebars.compile('Hello {{name}}')({name:'<synthetic>'}),'Hello &lt;synthetic&gt;');
    const ast=handlebars.parse('{{name}}');ast.blockParams={length:'0;syntheticCodeInjection();//'};
    assert.throws(()=>handlebars.precompile(ast));
  });
  test('backend: nodemailer JSON transport renders mail entirely in memory',options,async()=>{
    const transport=dep('nodemailer').createTransport({jsonTransport:true});
    try{
      const info=await transport.sendMail({from:'fixture@example.invalid',to:'sink@example.invalid',subject:'Synthetic',text:'No SMTP delivery'});
      assert.equal(JSON.parse(info.message).text,'No SMTP delivery');
    }finally{transport.close();}
  });
  test('backend: patched undici retains the MAU fetch API on owned loopback',options,async t=>{
    const mau=createRequire(path.join(base,'node_modules/@nestjs/mau/package.json')),undici=mau('undici');
    const port=await listener(t,(_req,res)=>{res.setHeader('content-type','application/json');res.end('{"synthetic":true}');});
    const dispatcher=new undici.Agent({keepAliveTimeout:1,keepAliveMaxTimeout:1});
    t.after(()=>dispatcher.close());
    const response=await undici.fetch('http://127.0.0.1:'+port,{dispatcher,signal:AbortSignal.timeout(2000)});
    assert.equal(response.status,200);assert.deepEqual(await response.json(),{synthetic:true});
  });
}

// These three former CRA adapter contracts now prove that their old entry
// points are absent and qualify the replacement configuration/data boundaries.
function removedFrontendChains(names){
 const lock=dep('./package-lock.json');
 for(const name of names)assert(!Object.keys(lock.packages).some(p=>p==='node_modules/'+name||p.endsWith('/node_modules/'+name)),name+' must remain absent');
}
if(scope==='frontend')test('frontend: Vite replaces the retired Tailwind/PostCSS config loader',options,async()=>{
 removedFrontendChains(['tailwindcss','postcss-load-config']);
 const {pathToFileURL}=require('node:url');
 const config=(await import(pathToFileURL(path.join(base,'vite.config.mjs')).href)).default({command:'build',mode:'production'});
 assert.equal(config.build.outDir,'build');assert.equal(config.server.strictPort,true);
 assert.notEqual(config.server.allowedHosts,true);assert.deepEqual(config.envPrefix,[]);
 assert.equal(config.define['process.env.NODE_ENV'],'"production"');
});
if(scope==='frontend')test('frontend: public serialization replaces retired worker serializers without injection',options,()=>{
 removedFrontendChains(['css-minimizer-webpack-plugin','rollup-plugin-terser','serialize-javascript']);
 const {publicEnvironment}=dep('./scripts/public-environment.cjs');
 const marker='" + syntheticCodeInjection() + "';
 const publicValues=publicEnvironment({REACT_APP_API_BASE:marker,VITE_SECRET:'SYNTHETIC_SECRET'},'production');
 let executed=false;
 const restored=vm.runInNewContext('('+JSON.stringify(publicValues)+')',{syntheticCodeInjection:()=>{executed=true;}},{timeout:1000});
 assert.equal(restored.REACT_APP_API_BASE,marker);assert.equal(executed,false);
 assert.equal(restored.VITE_SECRET,undefined);assert.equal(Object.keys(restored).length,2);
});
if(scope==='frontend')test('frontend: modern WebSocket echo works without retired SockJS/Faye drivers',options,async t=>{
 removedFrontendChains(['sockjs','faye-websocket','websocket-driver']);
 const WebSocket=dep('ws');
 const port=await listener(t,(_req,res)=>{res.statusCode=404;res.end();},server=>{
   const echo=new WebSocket.Server({server,path:'/fixture'});
   echo.on('connection',connection=>connection.on('message',data=>connection.send(data)));
   t.after(()=>echo.close());
 });
 const client=new WebSocket('ws://127.0.0.1:'+port+'/fixture',{perMessageDeflate:false,handshakeTimeout:2000});
 try{
  await once(client,'open');const message=once(client,'message',{signal:AbortSignal.timeout(2000)});
  client.send('synthetic echo Ω');assert.equal((await message)[0].toString(),'synthetic echo Ω');
  const closed=once(client,'close',{signal:AbortSignal.timeout(2000)});client.close(1000);await closed;
 }finally{client.terminate();}
});
