import React from 'react';
import {act,render,screen,fireEvent,waitFor,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router';
import ModerationCenter from './ModerationCenter';
import messages from '../content/reviewMessages.json';
let mockAuth:any;
let mockLang='en';
jest.mock('../context/AuthContext',()=>({useAuth:()=>mockAuth}));
jest.mock('../context/LanguageContext',()=>({useLang:()=>({lang:mockLang})}));
beforeEach(()=>{mockAuth={user:{id:1,email_verified:true},token:'fixture',loading:false};mockLang='en';global.fetch=jest.fn();});
afterEach(()=>jest.restoreAllMocks());
test('restricted member can see reason and appeal without moderator access',async()=>{global.fetch=jest.fn().mockImplementation(async(url,options)=>{if(options?.method==='POST')return {ok:true};if(url.endsWith('/queue'))return {ok:false,status:403};return {ok:true,json:async()=>({restriction:{level:2,blocked:true,until:'2026-11-23'},cases:[{id:7,confirmed_at:'2026-10-23'}],notifications:[{id:1,case_id:7,action:'confirm',reason:'Detailed decision reason'}]})};});render(<MemoryRouter><ModerationCenter/></MemoryRouter>);expect(await screen.findByText(/Detailed decision reason/)).toBeVisible();const appeal=screen.getByRole('button',{name:messages.en.appeal});expect(appeal).toBeDisabled();fireEvent.change(screen.getByLabelText(messages.en.reason),{target:{value:'Please independently reconsider this decision'}});fireEvent.click(appeal);await waitFor(()=>expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/7/appeal'),expect.objectContaining({method:'POST'})));expect(screen.queryByText(messages.en.queue)).toBeNull();await settled();});


const mine=()=>({restriction:{level:0,blocked:false,until:null},cases:[],notifications:[]});
const record={id:11,state:'pending',title:'Synthetic queue item',content:'Synthetic body'};
const ok=(data:any)=>({ok:true,status:200,json:async()=>data});
function deferred(){let resolve!:(data:any)=>void;let reject!:(error:Error)=>void;const promise=new Promise<any>((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function setup(ownData:any=mine(),queueData:any=[record],write:any={ok:true,status:200}){
 (fetch as jest.Mock).mockImplementation(async(url,options)=>options?.method==='POST'?write:ok(String(url).endsWith('/mine')?ownData:queueData));
}
const tree=()=> <MemoryRouter><ModerationCenter/></MemoryRouter>;
async function settled(){await waitFor(()=>expect(screen.getByRole('button',{name:'Refresh moderation data'})).toBeEnabled());}
const writeCalls=()=> (fetch as jest.Mock).mock.calls.filter(([,init])=>init?.method==='POST');
function explain(){fireEvent.change(screen.getByLabelText(messages.en.reason),{target:{value:'Synthetic decision reason'}});}

test('initial loading, independent data and explicit empty states',async()=>{
 const own=deferred(),queue=deferred();
 (fetch as jest.Mock).mockImplementation(url=>String(url).endsWith('/mine')?own.promise:queue.promise);
 render(tree());expect(screen.getByRole('status')).toHaveTextContent('Loading moderation data');
 expect(screen.getByRole('button',{name:'Refresh moderation data'})).toBeDisabled();
 await act(async()=>{own.resolve(ok(mine()));queue.resolve(ok([]));});await settled();
 expect(screen.getByText('No moderation cases or notifications.')).toBeVisible();
 expect(screen.getByText('No cases awaiting review.')).toBeVisible();
 expect(fetch).toHaveBeenCalledTimes(2);
});
test.each(['http','network','malformed'])('%s read failure is safe and read-only retry succeeds',async mode=>{
 if(mode==='network')(fetch as jest.Mock).mockRejectedValue(Error('private backend error'));
 else (fetch as jest.Mock).mockResolvedValue(mode==='http'?{ok:false,status:500}:ok({private:'bad payload'}));
 render(tree());expect(await screen.findByRole('alert')).toHaveTextContent('Moderation data could not be loaded');
 await settled();expect(screen.queryByText('private backend error')).toBeNull();
 setup();fireEvent.click(screen.getByRole('button',{name:'Refresh moderation data'}));
 await screen.findByText('Synthetic queue item',{exact:false});await settled();
 expect(screen.queryByRole('alert')).toBeNull();expect(writeCalls()).toHaveLength(0);
});
test('retry is single-flight even with consecutive clicks',async()=>{
 (fetch as jest.Mock).mockRejectedValue(Error());render(tree());await screen.findByRole('alert');await settled();
 const own=deferred(),queue=deferred();
 (fetch as jest.Mock).mockImplementation(url=>String(url).endsWith('/mine')?own.promise:queue.promise);
 const retry=screen.getByRole('button',{name:'Refresh moderation data'});fireEvent.click(retry);fireEvent.click(retry);
 expect(fetch).toHaveBeenCalledTimes(4);
 await act(async()=>{own.resolve(ok(mine()));queue.resolve(ok([]));});await settled();
});
test.each(['user','token','loading','logout'])('%s change hides all previous data and inputs on the first render',async mode=>{
 const ownData={...mine(),notifications:[{id:1,case_id:1,action:'hold',reason:'Previous session notice'}]};
 setup(ownData);const view=render(tree());await screen.findByText(/Previous session notice/);await settled();explain();
 const pending=deferred();(fetch as jest.Mock).mockReturnValue(pending.promise);
 if(mode==='user')mockAuth={...mockAuth,user:{id:2,email_verified:true}};
 if(mode==='token')mockAuth={...mockAuth,token:'rotated-fixture'};
 if(mode==='loading')mockAuth={...mockAuth,loading:true};
 if(mode==='logout')mockAuth={...mockAuth,user:null,token:null};
 view.rerender(tree());
 expect(screen.queryByText(/Previous session notice/)).toBeNull();
 expect(screen.queryByText(/Synthetic queue item/)).toBeNull();
 expect(screen.queryByDisplayValue('Synthetic decision reason')).toBeNull();
 view.unmount();await act(async()=>pending.resolve(ok(mine())));
});
test.each(['resolve','reject'])('late %s from a previous request cannot affect the new session',async mode=>{
 const old=deferred();(fetch as jest.Mock).mockReturnValue(old.promise);
 const view=render(tree());const signals=(fetch as jest.Mock).mock.calls.map(([,init])=>init.signal);
 mockAuth={...mockAuth,token:'new-session'};setup();view.rerender(tree());
 expect(signals.every(signal=>signal.aborted)).toBe(true);
 await screen.findByText(/Synthetic queue item/);await settled();
 await act(async()=>{if(mode==='resolve')old.resolve(ok({bad:'old session'}));else old.reject(Error('private late error'));});
 expect(screen.queryByRole('alert')).toBeNull();expect(screen.getByText(/Synthetic queue item/)).toBeVisible();
});
test('unmount aborts every outstanding read and ignores a late response',async()=>{
 const pending=deferred();(fetch as jest.Mock).mockReturnValue(pending.promise);
 const view=render(tree()),signals=(fetch as jest.Mock).mock.calls.map(([,init])=>init.signal);
 view.unmount();expect(signals).toHaveLength(2);expect(signals.every(signal=>signal.aborted)).toBe(true);
 await act(async()=>pending.resolve(ok(mine())));expect(screen.queryByRole('main')).toBeNull();
});
test.each([['mine',401],['queue',401],['mine',403],['queue',403]] as const)('%s HTTP %s clears the corresponding access',async(field,status)=>{
 (fetch as jest.Mock).mockImplementation(async url=>String(url).endsWith('/'+field)?{ok:false,status}:ok(String(url).endsWith('/mine')?mine():[record]));
 render(tree());await settled();
 if(status===401||field==='queue')expect(screen.queryByText(/Synthetic queue item/)).toBeNull();
 else expect(screen.getByText(/Synthetic queue item/)).toBeVisible();
 if(status===401||field==='mine')expect(screen.queryByText(messages.en.restricted)).toBeNull();
 expect(screen.getByText('Access to this moderation data is unavailable.')).toBeVisible();
});
test('401 immediately clears a successful section while the other body remains pending',async()=>{
 const own=deferred();(fetch as jest.Mock).mockImplementation(url=>String(url).endsWith('/mine')?own.promise:Promise.resolve(ok([record])));
 render(tree());await screen.findByText(/Synthetic queue item/);
 await act(async()=>own.resolve({ok:false,status:401}));
 expect(screen.queryByText(/Synthetic queue item/)).toBeNull();await settled();
});
test.each(['publish','hold','confirm'] as const)('preserves %s contract, single-flight action and no duplicate completed submission',async decision=>{
 const pending=deferred();setup(mine(),[record],pending.promise);render(tree());await settled();explain();
 const button=screen.getByRole('button',{name:messages.en[decision]});
 fireEvent.click(button);fireEvent.click(button);expect(writeCalls()).toHaveLength(1);
 expect(JSON.parse(writeCalls()[0][1].body)).toEqual({reason:'Synthetic decision reason',decision});
 expect(writeCalls()[0][1].headers.Authorization).toBe('Bearer fixture');
 expect(screen.getByRole('button',{name:'Refresh moderation data'})).toBeDisabled();
 await act(async()=>pending.resolve({ok:true,status:200}));await settled();
 explain();fireEvent.click(screen.getByRole('button',{name:messages.en[decision]}));
 expect(writeCalls()).toHaveLength(1);expect(screen.getByRole('alert')).toHaveTextContent('already submitted');
});
test.each([true,false])('preserves independent appeal resolution: revoke=%s',async revoke=>{
 setup(mine(),[{...record,appeal_id:3,appeal_reason:'Synthetic appeal'}]);render(tree());await settled();explain();
 fireEvent.click(within(screen.getByRole('article')).getByRole('button',{name:revoke?messages.en.revoke:messages.en.uphold}));
 await settled();expect(writeCalls()).toHaveLength(1);
 expect(writeCalls()[0][0]).toContain('/11/resolve-appeal');
 expect(JSON.parse(writeCalls()[0][1].body)).toEqual({reason:'Synthetic decision reason',revoke});
});
test('manual revoke preserves its endpoint and validation',async()=>{
 setup();render(tree());await settled();explain();
 const buttons=screen.getAllByRole('button',{name:messages.en.revoke});expect(buttons).toHaveLength(1);expect(buttons[0]).toBeDisabled();
 fireEvent.change(screen.getByLabelText(messages.en.caseId),{target:{value:'55'}});
 fireEvent.click(buttons[0]);await settled();
 expect(writeCalls()[0][0]).toContain('/55/revoke');expect(writeCalls()).toHaveLength(1);
});
test('a confirmed completed review does not block a later independent review round',async()=>{
 let queue=[record];
 (fetch as jest.Mock).mockImplementation(async(url,init)=>{
  if(init?.method==='POST'){queue=[];return {ok:true,status:200};}
  return ok(String(url).endsWith('/mine')?mine():queue);
 });
 render(tree());await settled();explain();fireEvent.click(screen.getByRole('button',{name:messages.en.publish}));await settled();
 expect(screen.queryByRole('article')).toBeNull();expect(writeCalls()).toHaveLength(1);
 queue=[record];fireEvent.click(screen.getByRole('button',{name:'Refresh moderation data'}));await settled();
 explain();fireEvent.click(screen.getByRole('button',{name:messages.en.publish}));await settled();
 expect(writeCalls()).toHaveLength(2);expect(screen.queryByRole('article')).toBeNull();
});
test.each([401,403])('administrative write HTTP %s closes queue without automatic retry',async status=>{
 setup(mine(),[record],{ok:false,status});render(tree());await settled();explain();
 fireEvent.click(screen.getByRole('button',{name:messages.en.publish}));
 await waitFor(()=>expect(screen.queryByRole('article')).toBeNull());
 expect(writeCalls()).toHaveLength(1);expect(fetch).toHaveBeenCalledTimes(3);
 if(status===401)expect(screen.queryByText(messages.en.restricted)).toBeNull();
});
test('appeal 403 clears mine but does not grant or remove unrelated queue authority',async()=>{
 const ownData={...mine(),cases:[{id:7,confirmed_at:'2026-10-23'}],notifications:[]};
 setup(ownData,[record],{ok:false,status:403});render(tree());await settled();explain();
 fireEvent.click(screen.getByRole('button',{name:messages.en.appeal}));
 await waitFor(()=>expect(screen.queryByText(messages.en.restricted)).toBeNull());
 expect(screen.getByRole('article')).toBeVisible();expect(writeCalls()).toHaveLength(1);
});
test.each(['network','http500'])('uncertain %s write only refreshes reads and cannot be resent',async mode=>{
 setup();const normal=(fetch as jest.Mock).getMockImplementation()!;
 (fetch as jest.Mock).mockImplementation((url,init)=>init?.method==='POST'?(mode==='network'?Promise.reject(Error('private failure')):Promise.resolve({ok:false,status:500})):normal(url,init));
 render(tree());await settled();explain();fireEvent.click(screen.getByRole('button',{name:messages.en.publish}));
 await settled();expect(screen.getByRole('alert')).toHaveTextContent('result is unconfirmed');
 expect(fetch).toHaveBeenCalledTimes(5);expect(writeCalls()).toHaveLength(1);
 fireEvent.click(screen.getByRole('button',{name:messages.en.publish}));expect(writeCalls()).toHaveLength(1);
 expect(screen.queryByText('private failure')).toBeNull();
});
test('primary uncertain write notice survives failure of its read-only reconciliation',async()=>{
 setup();const normal=(fetch as jest.Mock).getMockImplementation()!;let failed=false;
 (fetch as jest.Mock).mockImplementation((url,init)=>{if(init?.method==='POST'){failed=true;return Promise.reject(Error('private'));}return failed?Promise.reject(Error('read failed')):normal(url,init);});
 render(tree());await settled();explain();fireEvent.click(screen.getByRole('button',{name:messages.en.publish}));
 await settled();expect(screen.getAllByRole('alert')).toHaveLength(2);
 expect(screen.getByText(/action result is unconfirmed/)).toBeVisible();expect(screen.getByText(/Moderation data could not be loaded/)).toBeVisible();
 expect(writeCalls()).toHaveLength(1);
});
test.each(['logout','token','unmount'])('%s during a write aborts and does not refresh using old credentials',async mode=>{
 const pending=deferred();setup(mine(),[record],pending.promise);const view=render(tree());await settled();explain();
 fireEvent.click(screen.getByRole('button',{name:messages.en.publish}));const signal=writeCalls()[0][1].signal;
 if(mode==='unmount')view.unmount();else {mockAuth=mode==='logout'?{...mockAuth,user:null,token:null}:{...mockAuth,token:'new-session'};setup(mine(),[]);view.rerender(tree());}
 expect(signal.aborted).toBe(true);
 const count=(fetch as jest.Mock).mock.calls.length;await act(async()=>pending.resolve({ok:true,status:200}));
 expect((fetch as jest.Mock).mock.calls.length).toBe(count);
 expect(screen.queryByText(/Synthetic queue item/)).toBeNull();
});
test('bounded read timeout is a safe error and cleanup leaves no timers',async()=>{
 jest.useFakeTimers();
 try{
  const timers=jest.spyOn(global,'setTimeout'),cleared=jest.spyOn(global,'clearTimeout');
  (fetch as jest.Mock).mockImplementation(()=>new Promise(()=>{}));const view=render(tree());
  await act(async()=>{jest.advanceTimersByTime(10000);});
  expect(screen.getByRole('alert')).toHaveTextContent('Moderation data could not be loaded');
  expect(screen.getByRole('button',{name:'Refresh moderation data'})).toBeEnabled();
  await act(async()=>view.unmount());jest.runAllTicks();
  const deadlines=timers.mock.calls.map((args,index)=>({delay:args[1],handle:timers.mock.results[index].value})).filter(timer=>timer.delay===10000);
  expect(deadlines).toHaveLength(2);deadlines.forEach(timer=>expect(cleared).toHaveBeenCalledWith(timer.handle));
  expect(jest.getTimerCount()).toBe(0);
 }finally{jest.restoreAllMocks();jest.useRealTimers();}
});
test('PostgreSQL bigserial string identities preserve cases, notices and action contracts',async()=>{
 const ownData={...mine(),cases:[{id:'7',confirmed_at:'2026-10-23'}],notifications:[{id:'2',case_id:'7',action:'confirm',reason:'Synthetic string ID notice'}]};
 setup(ownData,[{...record,id:'11',appeal_id:'3'}]);render(tree());await settled();
 expect(screen.getByText(/Synthetic string ID notice/)).toBeVisible();explain();
 fireEvent.click(within(screen.getByRole('article')).getByRole('button',{name:messages.en.uphold}));await settled();
 expect(writeCalls()).toHaveLength(1);expect(writeCalls()[0][0]).toContain('/11/resolve-appeal');
});
test.each(['9007199254740992','1e2','01','-1'])('unsafe or noncanonical identifier %s fails closed',async id=>{
 setup(mine(),[{...record,id}]);render(tree());await settled();
 expect(screen.getByRole('alert')).toHaveTextContent('Moderation data could not be loaded');expect(screen.queryByRole('article')).toBeNull();
});
test.each([
 ['en','Moderation data could not be loaded.','Refresh moderation data'],
 ['ru','Не удалось загрузить данные модерации.','Обновить данные модерации'],
 ['de','Moderationsdaten konnten nicht geladen werden.','Moderationsdaten aktualisieren'],
 ['fr','Impossible de charger les données de modération.','Actualiser les données de modération'],
])('%s has safe localized reliability states',async(lang,error,retry)=>{
 mockLang=lang;(fetch as jest.Mock).mockRejectedValue(Error('private'));render(tree());
 expect(await screen.findByRole('alert')).toHaveTextContent(error);
 expect(screen.getByRole('button',{name:retry})).toBeEnabled();
});
