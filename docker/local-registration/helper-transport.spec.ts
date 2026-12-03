import {win32,posix} from 'node:path';

// Exercise the actual validator with both host path dialects. The sole transport
// dependency is synthetic: no executable, daemon, filesystem or credential IO.
describe.each([
  ['Windows',win32,'C:\\fixture\\docker.exe','C:\\fixture\\repository','C:fixture\\docker.exe'],
  ['POSIX',posix,'/fixture/docker','/fixture/repository','C:\\fixture\\docker.exe'],
] as const)('%s explicit helper transport',(_name,paths,executable,root,foreign)=>{
  let transport:typeof import('./helper-creation').helperDockerTransport;
  let exec:jest.Mock;
  beforeEach(()=>{
    exec=jest.fn((_file,_args,_options,done)=>done(null,'synthetic-result'));
    jest.doMock('node:path',()=>({...jest.requireActual('node:path'),isAbsolute:paths.isAbsolute}));
    jest.doMock('node:child_process',()=>({...jest.requireActual('node:child_process'),execFile:exec}));
    jest.isolateModules(()=>{transport=require('./helper-creation').helperDockerTransport;});
  });
  afterEach(()=>{jest.dontMock('node:path');jest.dontMock('node:child_process');});

  test('valid full path constructs lazily and invokes only the injected transport',async()=>{
    const docker=transport(root,executable);
    expect(exec).not.toHaveBeenCalled();
    await expect(docker(['--version'])).resolves.toBe('synthetic-result');
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec.mock.calls[0].slice(0,2)).toEqual([executable,['--version']]);
    expect(exec.mock.calls[0][2]).toMatchObject({cwd:root,shell:false,windowsHide:true,timeout:10000,maxBuffer:16*1024*1024});
  });
  test.each(['','docker','./docker','relative/docker.exe'])('rejects absent/relative CLI %j without IO',value=>{
    expect(()=>transport(root,value)).toThrow('HELPER_CREATION_BLOCKED:EXPLICIT_DOCKER_CLI_REQUIRED');
    expect(exec).not.toHaveBeenCalled();
  });
  test('rejects a path that is not absolute in the selected host dialect without IO',()=>{
    expect(()=>transport(root,foreign)).toThrow('EXPLICIT_DOCKER_CLI_REQUIRED');
    expect(exec).not.toHaveBeenCalled();
  });
  test('rejects a different executable without IO',()=>{
    expect(()=>transport(root,paths.join(root,'not-docker'))).toThrow('EXPLICIT_DOCKER_CLI_REQUIRED');
    expect(exec).not.toHaveBeenCalled();
  });
  test('transport errors fail closed and do not reveal stderr or retry',async()=>{
    exec.mockImplementationOnce((_f,_a,_o,done)=>done(new Error('synthetic private transport detail'),'','private stderr'));
    await expect(transport(root,executable)(['synthetic-only'])).rejects.toThrow('HELPER_CREATION_BLOCKED:DOCKER_OPERATION_FAILED_UNKNOWN_IF_MUTATING');
    expect(exec).toHaveBeenCalledTimes(1);
  });
});
