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
  // Upstream evidence: fastify/fast-uri v3.1.8...v3.1.9, especially
  // 597f254 (scheme), b110a35 (relative), ddfc6a5 (host), 39e6493 (suffix).
  // Terser: bab93bde6e2156cdd2fdd27eadc4dffd7362dee3, v5.51.3.
  // Resolve every locked instance and every declared consumer, rather than
  // testing only a convenient hoisted copy. npm ls --all additionally refuses
  // missing, invalid and extraneous installed dependencies in CI.
  function securityInstances(name,requireSafeVersion=false){
    const lock=JSON.parse(fs.readFileSync(path.join(base,'package-lock.json'),'utf8'));
    const semver=dep('semver'),instances=new Map();
    const safe=name==='fast-uri'?'>=3.1.9 <4 || >=4.2.3':'>=4.8.2 <5 || >=5.51.3';
    for(const [location,entry] of Object.entries(lock.packages)){
      if(location!=='node_modules/'+name&&!location.endsWith('/node_modules/'+name))continue;
      const file=fs.realpathSync(path.join(base,location,'package.json'));
      const installed=JSON.parse(fs.readFileSync(file,'utf8'));
      assert.equal(installed.name,name);assert.equal(installed.version,entry.version,location);
      if(requireSafeVersion)assert(semver.satisfies(installed.version,safe),name+' must exclude the five known advisory ranges');
      instances.set(file,{location,version:installed.version,api:createRequire(file)(name)});
    }
    assert(instances.size>0,'mandatory installed '+name+' instances');
    let consumers=0;
    for(const [location,entry] of Object.entries(lock.packages)){
      if(!['dependencies','optionalDependencies','peerDependencies'].some(field=>entry[field]?.[name]))continue;
      const consumer=createRequire(path.join(base,location,'package.json'));
      const resolved=fs.realpathSync(consumer.resolve(name+'/package.json'));
      assert(instances.has(resolved),location+' must resolve to a checked locked '+name);
      assert.equal(consumer(name),instances.get(resolved).api);
      consumers++;
    }
    assert(consumers>0,'actual consumer resolution required for '+name);
    return [...instances.values()];
  }
  test('backend: installed security targets match lockfile and actual consumers',options,t=>{
    for(const name of ['fast-uri','terser'])for(const instance of securityInstances(name,true)){
      t.diagnostic(name+' '+instance.version+' '+instance.location);
    }
  });
  test('backend: GHSA-w74x-v6f9-j3xg rejects encoded URI schemes',options,()=>{
    for(const {api:uri} of securityInstances('fast-uri')){
      for(const input of ['%6Aavascript:alert(1)','%u006Aavascript:alert(1)','ht%74ps://example.invalid/']){
        assert.equal(uri.parse(input).error,'URI scheme is malformed.');
        assert.equal(uri.normalize(input),input);
        assert.throws(()=>uri.resolve('https://example.invalid/app/',input),/URI scheme is malformed\./);
      }
      assert.equal(uri.equal('%68ttp://a/','http://a/'),false);
      assert.equal(uri.normalize('HTTPS://Example.COM:443/a'),'https://example.com/a');
    }
  });
  test('backend: GHSA-xhq7-xmqj-769h preserves relative reference meaning',options,()=>{
    for(const {api:uri} of securityInstances('fast-uri')){
      assert.equal(uri.normalize('a/../b'),'b');
      assert.equal(uri.normalize('../x'),'../x');
      assert.equal(uri.normalize('x/..'),'./');
      assert.equal(uri.equal('../x','x'),false);
      for(const ref of ['a/../b','../x','x/..','./a:b']){
        assert.equal(uri.resolve('https://example.invalid/p/q/r',uri.normalize(ref)),
          uri.resolve('https://example.invalid/p/q/r',ref));
      }
      assert.equal(uri.resolve('https://example.invalid/p/q/r','../x'),'https://example.invalid/p/x');
    }
  });
  test('backend: GHSA-wjr9-j795-jxcr rejects ambiguous domain hosts',options,()=>{
    for(const {api:uri} of securityInstances('fast-uri')){
      for(const scheme of ['http','https','ws','wss'])for(const host of ['b@evil.example','ev\til.example','ev\nil.example','ev\ril.example']){
        const input=scheme+'://user@'+host+'/path';
        assert.equal(uri.parse(input).error,'URI host is malformed.');
        assert.equal(uri.normalize(input),input);
        assert.equal(uri.equal(input,input),false);
        assert.throws(()=>uri.resolve(scheme+'://trusted.example/','//user@'+host+'/path'),/URI host is malformed\./);
      }
      assert.equal(uri.normalize('http://Example.COM/'),'http://example.com/');
      assert.equal(uri.resolve('http://trusted.example/','//user@example.com/p'),'http://user@example.com/p');
    }
  });
  test('backend: GHSA-333x-w4r6-6crp keeps suffix references inert',options,()=>{
    for(const {api:uri} of securityInstances('fast-uri')){
      const suffix={reference:'suffix',scheme:'x'};
      assert.equal(uri.normalize('javascript:alert(1)',suffix),'javascript%3Aalert(1)');
      for(const input of ['javascript:alert(1)','data:text/html,x','vbscript:msgbox(1)']){
        const normalized=uri.normalize(input,suffix);
        assert(!/^(?:javascript|data|vbscript):/i.test(normalized));
        assert.equal(uri.parse(normalized).scheme,undefined);
      }
      assert.equal(uri.normalize('path/to/file',suffix),'path/to/file');
      assert.equal(uri.normalize('a/b:c',suffix),'a/b:c');
    }
  });
  test('backend: AJV resolves local escaped and relative external schema references',options,()=>{
    const lock=JSON.parse(fs.readFileSync(path.join(base,'package-lock.json'),'utf8'));
    let count=0;
    for(const [location,entry] of Object.entries(lock.packages)){
      if(!entry.dependencies?.['fast-uri'])continue;
      const file=path.join(base,location,'package.json');
      if(JSON.parse(fs.readFileSync(file,'utf8')).name!=='ajv')continue;
      const consumer=createRequire(file),Ajv=consumer('ajv'),uri=consumer('fast-uri');
      const ajv=new Ajv({uriResolver:uri});
      const validate=ajv.compile({$ref:'#/definitions/Record%3Cstring%2CPerson%3E',definitions:{
        Person:{type:'object',properties:{firstName:{type:'string'}}},
        'Record<string,Person>':{type:'object',additionalProperties:{$ref:'#/definitions/Person'}}
      }});
      assert.equal(validate({joe:{firstName:'Joe'}}),true);
      assert.equal(validate({joe:{firstName:42}}),false);
      ajv.addSchema({$id:'https://schemas.example.invalid/common.json',type:'string'});
      const relative=ajv.compile({$id:'https://schemas.example.invalid/forms/person.json',type:'object',
        properties:{name:{$ref:'../common.json'}},required:['name']});
      assert.equal(relative({name:'synthetic'}),true);assert.equal(relative({name:42}),false);
      count++;
    }
    assert(count>0,'actual AJV consumer required');
  });
  test('backend: GHSA-6jpm-p5cq-9q44 excludes input sourcesContent without opt-in',options,async()=>{
    for(const {api:terser} of securityInstances('terser')){
      const marker='SYNTHETIC_SOURCE_CONTENT_NOT_FOR_OUTPUT';
      const content={version:3,file:'input.js',sources:['original.js'],names:[],mappings:'AAAA',
        sourcesContent:['/* '+marker+' */\nvar answer = 1 + 2;']};
      for(const includeSources of [false,true]){
        const out=await terser.minify({'input.js':'var answer = 1 + 2;'},
          {compress:true,mangle:false,sourceMap:{content,filename:'out.js',includeSources}});
        assert.equal(out.error,undefined);assert(out.code.length>0);
        assert.equal(vm.runInNewContext(out.code+';answer'),3);
        const map=JSON.parse(out.map);assert.equal(map.version,3);assert.equal(map.file,'out.js');
        assert(map.sources.includes('original.js'));assert(map.mappings.length>0);
        if(includeSources)assert(map.sourcesContent.some(source=>source?.includes(marker)));
        else {assert.equal(map.sourcesContent,undefined);assert(!out.map.includes(marker));}
      }
    }
  });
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
