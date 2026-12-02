import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {EventEmitter} from 'node:events';

const source=readFileSync(join(__dirname,'../docker/historical/finance-full-suite-guard.cjs'),'utf8');
test('guarded CI discovery includes application and offline Docker contract suites',()=>{
 const config=JSON.parse(readFileSync(join(__dirname,'../docker/historical/jest.finance-full.json'),'utf8'));
 expect(config.roots).toEqual(expect.arrayContaining(['<rootDir>/src','<rootDir>/docker']));
});

function fixture(){
 class Socket {connect(..._args:unknown[]){return 'CONNECTED';}}
 class Server extends EventEmitter {
  calls:unknown[]=[];
  listen(options:unknown,callback?:()=>void){this.calls.push(options);this.emit('listening');callback?.();return this;}
  address(){return {port:43210};}
  close(){this.emit('close');}
 }
 const net={Socket,Server};let denyInstalls=0;
 const load=()=>runInNewContext(source,{require:(name:string)=>{
  if(name==='node:net')return net;
  if(name==='./finance-offline-process-guard.cjs'){
   denyInstalls++;
   Socket.prototype.connect=()=>{throw Error('OFFLINE_NETWORK_FORBIDDEN');};
   return {};
  }
  throw Error('UNEXPECTED_IMPORT');
 }});
 return {Socket,Server,load,denyInstalls:()=>denyInstalls};
}

test('repeated Jest contexts do not stack shared network wrappers or bypass per-context denies',()=>{
 const f=fixture();f.load();
 const listen=f.Server.prototype.listen,connect=f.Socket.prototype.connect;
 for(let i=0;i<20;i++)f.load();
 expect(f.denyInstalls()).toBe(21);
 expect(f.Server.prototype.listen).toBe(listen);
 expect(f.Socket.prototype.connect).toBe(connect);
 const server=new f.Server();server.listen({port:0});
 expect(server.calls).toEqual([{port:0,host:'127.0.0.1'}]);
 expect(server.listenerCount('listening')).toBe(0);
 expect(server.listenerCount('close')).toBe(1);
 expect(new f.Socket().connect({port:43210,host:'127.0.0.1'})).toBe('CONNECTED');
 server.close();
 expect(()=>new f.Socket().connect({port:43210,host:'127.0.0.1'})).toThrow('TEST_OWNED_LOOPBACK_ONLY');
});

test('the shared guard continues to deny fixed listeners, unowned ports and external hosts',()=>{
 const f=fixture();f.load();f.load();
 expect(()=>new f.Server().listen(5432)).toThrow('TEST_EPHEMERAL_LISTENER_REQUIRED');
 expect(()=>new f.Socket().connect({port:5432,host:'127.0.0.1'})).toThrow('TEST_OWNED_LOOPBACK_ONLY');
 const server=new f.Server();server.listen({port:0});
 expect(()=>new f.Socket().connect({port:43210,host:'example.invalid'})).toThrow('TEST_OWNED_LOOPBACK_ONLY');
 server.close();
});

test('changed shared listener guard fails closed on the next context',()=>{
 const f=fixture();f.load();
 f.Server.prototype.listen=function(){return this;};
 expect(()=>f.load()).toThrow('TEST_NETWORK_GUARD_CHANGED');
 expect(()=>new f.Socket().connect()).toThrow('OFFLINE_NETWORK_FORBIDDEN');
});
