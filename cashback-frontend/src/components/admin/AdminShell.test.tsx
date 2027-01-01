import React from 'react';
import { MemoryRouter } from 'react-router';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminShell from './AdminShell';
import { adminMessages } from '../../admin/adminMessages';
import { deniedCapabilities } from '../../admin/contracts';
import { CatalogOffer, demoCatalogProvider } from '../../catalog';
import { demoPartnerProvider, PartnerDirectory } from '../../partnerDirectory';
import { StagingAdminShell } from './AdminShell';
import { syntheticAdminFixture } from '../../admin/catalogDirectory';
let mockAuth:any, mockLang='en';
jest.mock('../../context/AuthContext',()=>({useAuth:()=>mockAuth}));
jest.mock('../../context/LanguageContext',()=>({useLang:()=>({lang:mockLang})}));
jest.mock('../FunctionalStagingGate',()=>{
 const oldStaging=process.env.REACT_APP_STAGING,oldWorkflows=process.env.REACT_APP_STAGING_WORKFLOWS,oldApi=process.env.REACT_APP_API_BASE;
 process.env.REACT_APP_STAGING='true';process.env.REACT_APP_STAGING_WORKFLOWS='synthetic-v1';process.env.REACT_APP_API_BASE='/api';
 const actual=jest.requireActual('../FunctionalStagingGate');
 if(oldStaging===undefined)delete process.env.REACT_APP_STAGING;else process.env.REACT_APP_STAGING=oldStaging;
 if(oldWorkflows===undefined)delete process.env.REACT_APP_STAGING_WORKFLOWS;else process.env.REACT_APP_STAGING_WORKFLOWS=oldWorkflows;
 if(oldApi===undefined)delete process.env.REACT_APP_API_BASE;else process.env.REACT_APP_API_BASE=oldApi;
 return {__esModule:true,...actual};
});
jest.mock('../../pages/ModerationCenter',()=>({__esModule:true,default:()=> <p>Confirmed moderation component</p>}));
beforeEach(()=>{mockLang='en';mockAuth={user:null,token:null,loading:false};global.fetch=jest.fn();});
const empty={load:async()=>[]};
afterEach(() => jest.restoreAllMocks());
function select(name:string){fireEvent.click(screen.getByRole('button',{name}));}
test.each(['logout','token','user','section'])('catalog pending read is cancelled on %s without stale content', async mode => {
 mockAuth={user:{id:1,email:'synthetic@example.invalid',email_verified:true},token:'synthetic',loading:false};
 const view=render(<AdminShell/>); await screen.findByText('100');
 let resolve!: (items: readonly CatalogOffer[]) => void;
 const spy=jest.spyOn(demoCatalogProvider,'load').mockImplementationOnce(() => new Promise(r => { resolve=r; }));
 select('Catalog'); await waitFor(() => expect(spy).toHaveBeenCalledTimes(1)); const signal=spy.mock.calls[0][0];
 if(mode==='section')select('Users');else{mockAuth=mode==='logout'?{user:null,token:null,loading:false}:mode==='token'?{...mockAuth,token:'changed'}:{...mockAuth,user:{...mockAuth.user,id:2}};view.rerender(<AdminShell/>);}
 expect(signal.aborted).toBe(true); await act(async () => resolve([])); expect(screen.queryByRole('table',{name:adminMessages('en').catalog.table})).toBeNull(); expect(fetch).not.toHaveBeenCalled();
});
test.each(['ru','en','de','fr'])('six localized sections, default deny and unavailable data (%s)',async lang=>{
 mockLang=lang;const t=adminMessages(lang);render(<AdminShell catalogProvider={empty}/>);
 for(const label of t.sections)expect(screen.getByRole('button',{name:label})).toBeVisible();
 await screen.findByText(t.empty);expect(screen.getByText(t.unknown)).toBeVisible();
 select(t.sections[1]);expect(screen.getByText(t.denied)).toBeVisible();
 for(const i of [2,5]){select(t.sections[i]);expect(await screen.findByText(t.unavailable)).toBeVisible();expect(screen.queryByText('0')).toBeNull();}
 expect(fetch).not.toHaveBeenCalled();expect(deniedCapabilities.moderation).toBe(false);
});
test('confirmed zero has source/time; errors are safe and retry is read-only',async()=>{
 const provider={load:jest.fn().mockRejectedValueOnce(Error('secret')).mockResolvedValue([])};
 render(<AdminShell catalogProvider={provider}/>);expect(screen.getByRole('status')).toBeVisible();
 expect(await screen.findByRole('alert')).not.toHaveTextContent('secret');select('Retry');
 expect(await screen.findByText('0')).toBeVisible();expect(screen.getByText('CatalogProvider')).toBeVisible();
 expect(screen.getByText(/^\d{4}-\d\d-\d\dT/)).toHaveAttribute('datetime',expect.stringMatching(/^\d{4}-/));expect(fetch).not.toHaveBeenCalled();
});
test('catalog and partners reuse demo providers without writes',async()=>{
 render(<AdminShell/>);await screen.findByText('100');select('Catalog');
 await screen.findByRole('table',{name:adminMessages('en').catalog.table});
 expect(screen.getAllByRole('row')).toHaveLength(26);expect(screen.getByText('Matching offers: 100')).toBeVisible();
 select('Partners');await screen.findByRole('table',{name:adminMessages('en').partners.table});expect(screen.getAllByRole('row')).toHaveLength(6);
 expect(fetch).not.toHaveBeenCalled();expect(screen.queryByRole('button',{name:/buy|purchase/i})).toBeNull();
});

test.each(['logout','token','user','section'])('partners pending read is cancelled on %s without cross-section leakage', async mode => {
 mockAuth={user:{id:1,email:'synthetic@example.invalid',email_verified:true},token:'synthetic',loading:false};
 let resolve!: (value: PartnerDirectory) => void;
 const spy=jest.spyOn(demoPartnerProvider,'load').mockReturnValue(new Promise(r => { resolve=r; }));
 const view=render(<AdminShell catalogProvider={empty}/>);select('Partners');await waitFor(()=>expect(spy).toHaveBeenCalledTimes(1)); const signal=spy.mock.calls[0][0];
 if(mode==='section')select('Catalog');else{mockAuth=mode==='logout'?{user:null,token:null,loading:false}:mode==='token'?{...mockAuth,token:'changed'}:{...mockAuth,user:{...mockAuth.user,id:2}};view.rerender(<AdminShell catalogProvider={empty}/>);}
 expect(signal.aborted).toBe(true);await act(async()=>resolve({partners:[],sellers:[]}));expect(screen.queryByRole('table',{name:adminMessages('en').partners.table})).toBeNull();expect(fetch).not.toHaveBeenCalled();
});
test('protected component mounts only after session-bound server permission',async()=>{
 mockAuth={user:{id:1,email:'one@example.invalid',email_verified:true},token:'synthetic',loading:false};
 let resolve!:(v:any)=>void;(fetch as jest.Mock).mockReturnValue(new Promise(r=>{resolve=r;}));
 const view=render(<AdminShell catalogProvider={empty}/>);select('Moderation');expect(screen.getByRole('status')).toBeVisible();
 expect(screen.queryByText('Confirmed moderation component')).toBeNull();
 await act(async()=>resolve({ok:true,json:async()=>({profile:'synthetic-v1',userId:1,permissions:{moderation:true}})}));
 expect(await screen.findByText('Confirmed moderation component')).toBeVisible();
 mockAuth={...mockAuth,token:'rotated'};view.rerender(<AdminShell catalogProvider={empty}/>);
 expect(screen.queryByText('Confirmed moderation component')).toBeNull();
 await screen.findByText('0');expect((fetch as jest.Mock).mock.calls.every(([,options])=>!options.method)).toBe(true);
});
test.each(['logout','user','token','unmount'])('pending permission cancelled on %s; late receipt ignored',async mode=>{
 mockAuth={user:{id:1,email:'one@example.invalid',email_verified:true},token:'synthetic',loading:false};
 let resolve!:(v:any)=>void;(fetch as jest.Mock).mockReturnValue(new Promise(r=>{resolve=r;}));
 const view=render(<AdminShell catalogProvider={empty}/>);select('Moderation');
 const signal=(fetch as jest.Mock).mock.calls[0][1].signal;
 if(mode==='unmount')view.unmount();else{mockAuth=mode==='logout'?{user:null,token:null}:mode==='user'?{...mockAuth,user:{...mockAuth.user,id:2}}:{...mockAuth,token:'next'};view.rerender(<AdminShell catalogProvider={empty}/>);}
 expect(signal.aborted).toBe(true);
 await act(async()=>resolve({ok:true,json:async()=>({profile:'synthetic-v1',userId:1,permissions:{moderation:true}})}));
 expect(screen.queryByText('Confirmed moderation component')).toBeNull();
});
test.each([401,403])('unconfirmed HTTP %s never loads moderation',async status=>{
 mockAuth={user:{id:1,email:'one@example.invalid',email_verified:true},token:'synthetic',loading:false};
 (fetch as jest.Mock).mockResolvedValue({ok:false,status});render(<AdminShell catalogProvider={empty}/>);select('Moderation');
 expect(await screen.findByText(adminMessages('en').denied)).toBeVisible();expect(fetch).toHaveBeenCalledTimes(1);
});
test.each(['network','http'])('access check %s error supports read-only retry',async mode=>{
 mockAuth={user:{id:1,email:'one@example.invalid',email_verified:true},token:'synthetic',loading:false};
 if(mode==='network')(fetch as jest.Mock).mockRejectedValue(Error('private'));
 else (fetch as jest.Mock).mockResolvedValue({ok:false,status:500});
 render(<AdminShell catalogProvider={empty}/>);select('Moderation');
 expect(await screen.findByRole('alert')).not.toHaveTextContent('private');
 (fetch as jest.Mock).mockResolvedValue({ok:true,json:async()=>({profile:'synthetic-v1',userId:1,permissions:{moderation:true}})});
 select('Retry');expect(await screen.findByText('Confirmed moderation component')).toBeVisible();
 expect(fetch).toHaveBeenCalledTimes(2);
});
test.each(['unverified','ordinary','wrong-user','missing-grant'])('%s identity cannot unlock moderation',async mode=>{
 mockAuth={user:{id:1,email:mode==='ordinary'?'one@example.com':'one@example.invalid',email_verified:mode!=='unverified'},token:'synthetic',loading:false};
 (fetch as jest.Mock).mockResolvedValue({ok:true,json:async()=>({profile:'synthetic-v1',userId:mode==='wrong-user'?2:1,permissions:{moderation:mode!=='missing-grant'}})});
 render(<AdminShell catalogProvider={empty}/>);select('Moderation');
 await waitFor(()=>expect(screen.getByText(adminMessages('en').denied)).toBeVisible());
 expect(screen.queryByText('Confirmed moderation component')).toBeNull();
 expect(fetch).toHaveBeenCalledTimes(mode==='ordinary'||mode==='unverified'?0:1);
});

test('users directory reuses injected read-only list and detail without permission inference', async () => {
 const syntheticUser={id:7,emailVerified:true,accountStatus:'active' as const};
 const userProvider={source:'mock' as const,list:jest.fn().mockResolvedValue({status:'ready',data:{items:[syntheticUser],nextCursor:null}}),detail:jest.fn().mockResolvedValue({status:'ready',data:syntheticUser})};
 render(<AdminShell catalogProvider={empty} userProvider={userProvider}/>);select('Users');
 fireEvent.click(await screen.findByRole('button',{name:'User details 7'}));
 await waitFor(()=>expect(userProvider.detail).toHaveBeenCalledWith(7,expect.any(AbortSignal)));
 expect(fetch).not.toHaveBeenCalled();select('Audit');expect(await screen.findByText(adminMessages('en').unavailable)).toBeVisible();
});

test.each(['logout','token','user','section'])('users pending read is cancelled on %s and late data cannot reappear',async mode=>{
 mockAuth={user:{id:1,email:'synthetic@example.invalid',email_verified:true},token:'synthetic',loading:false};
 let resolve!:(value:any)=>void;
 const userProvider={source:'mock' as const,list:jest.fn().mockReturnValue(new Promise(r=>{resolve=r;})),detail:jest.fn()};
 const view=render(<AdminShell catalogProvider={empty} userProvider={userProvider}/>);select('Users');
 await waitFor(()=>expect(userProvider.list).toHaveBeenCalledTimes(1));const signal=userProvider.list.mock.calls[0][1];
 if(mode==='section')select('Audit');else{mockAuth=mode==='logout'?{user:null,token:null,loading:false}:mode==='token'?{...mockAuth,token:'changed'}:{...mockAuth,user:{...mockAuth.user,id:2}};view.rerender(<AdminShell catalogProvider={empty} userProvider={userProvider}/>);}
 expect(signal.aborted).toBe(true);
 await act(async()=>resolve({status:'ready',data:{items:[{id:7,emailVerified:true,accountStatus:'active'}],nextCursor:null}}));
 expect(screen.queryByRole('table',{name:'User directory'})).toBeNull();expect(fetch).not.toHaveBeenCalled();
});

test('audit provider is injected independently and Users-to-Audit transitions clear both sections', async () => {
 const auditEvent={id:'9',actorId:1,action:'users:update' as const,target:'user' as const,targetId:7,reason:'access_review' as const,result:'denied' as const,time:'2026-12-28T00:00:00.000Z',requestId:'12345678-1234-4123-8123-123456789abc'};
 const auditProvider={source:'mock' as const,list:jest.fn().mockResolvedValue({status:'ready',data:{items:[auditEvent],nextCursor:null}})};
 const userProvider={source:'mock' as const,list:jest.fn().mockResolvedValue({status:'ready',data:{items:[{id:7,emailVerified:true,accountStatus:'active'}],nextCursor:null}}),detail:jest.fn()};
 render(<AdminShell catalogProvider={empty} userProvider={userProvider} auditProvider={auditProvider}/>);select('Users');await screen.findByRole('table',{name:'User directory'});
 select('Audit');expect(await screen.findByRole('table',{name:'Audit events'})).toBeVisible();expect(screen.queryByRole('table',{name:'User directory'})).toBeNull();
 select('Users');expect(await screen.findByRole('table',{name:'User directory'})).toBeVisible();expect(screen.queryByRole('table',{name:'Audit events'})).toBeNull();expect(fetch).not.toHaveBeenCalled();
});

test.each(['logout','token','user','section'])('audit pending read is cancelled on %s without cross-section leakage',async mode=>{
 mockAuth={user:{id:1,email:'synthetic@example.invalid',email_verified:true},token:'synthetic',loading:false};
 let resolve!:(value:any)=>void;const auditProvider={source:'mock' as const,list:jest.fn().mockReturnValue(new Promise(r=>{resolve=r;}))};
 const view=render(<AdminShell catalogProvider={empty} auditProvider={auditProvider}/>);select('Audit');await waitFor(()=>expect(auditProvider.list).toHaveBeenCalledTimes(1));const signal=auditProvider.list.mock.calls[0][1];
 if(mode==='section')select('Users');else{mockAuth=mode==='logout'?{user:null,token:null,loading:false}:mode==='token'?{...mockAuth,token:'changed'}:{...mockAuth,user:{...mockAuth.user,id:2}};view.rerender(<AdminShell catalogProvider={empty} auditProvider={auditProvider}/>);}
 expect(signal.aborted).toBe(true);await act(async()=>resolve({status:'ready',data:{items:[],nextCursor:null}}));
 expect(screen.queryByText(adminMessages('en').audit.empty)).toBeNull();expect(fetch).not.toHaveBeenCalled();
});
test('source selection is explicit, default DEMO remains intact and sections reuse synthetic projection',async()=>{
 render(<AdminShell/>);select('Catalog');await screen.findByRole('table',{name:adminMessages('en').catalog.table});
 expect(screen.getByLabelText('Data source')).toHaveValue('demo');fireEvent.change(screen.getByLabelText('Data source'),{target:{value:'synthetic'}});
 expect(await screen.findByRole('table',{name:'Synthetic catalog'})).toBeVisible();expect(screen.queryByText(adminMessages('en').catalog.source)).toBeNull();
 select('Partners');expect(await screen.findByRole('table',{name:'Synthetic source diagnostics'})).toBeVisible();expect(fetch).not.toHaveBeenCalled();
});
test.each(['logout','token','user','section'])('synthetic pending read clears on %s and ignores late settlement',async mode=>{
 mockAuth={user:{id:1,email:'one@example.invalid',email_verified:true},token:'synthetic',loading:false};
 const source=syntheticAdminFixture(Date.UTC(2027,0,1,12));let resolve!:(v:unknown)=>void;
 const pending={...source,provider:{kind:'synthetic-snapshot' as const,read:jest.fn(()=>new Promise(r=>{resolve=r;}))}} as unknown as typeof source;
 const view=render(<AdminShell syntheticSource={pending}/>);select('Catalog');fireEvent.change(screen.getByLabelText('Data source'),{target:{value:'synthetic'}});
 if(mode==='section')select('Users');else{mockAuth=mode==='logout'?{user:null,token:null,loading:false}:mode==='token'?{...mockAuth,token:'changed'}:{...mockAuth,user:{...mockAuth.user,id:2}};view.rerender(<AdminShell syntheticSource={pending}/>);}
 await act(async()=>resolve(source.provider.read(source.referenceTime)));expect(screen.queryByRole('table',{name:'Synthetic catalog'})).toBeNull();expect(screen.queryByText('Synthetic product')).toBeNull();
});
test.each(['anonymous','ordinary','unverified','denied','allowed'] as const)('staging route source selector requires existing capability gate: %s',async mode=>{
 mockAuth=mode==='anonymous'?{user:null,token:null,loading:false}:{user:{id:1,email:mode==='ordinary'?'person@example.com':'one@example.invalid',email_verified:mode!=='unverified'},token:'synthetic',loading:false};
 (fetch as jest.Mock).mockResolvedValue({ok:true,json:async()=>({profile:'synthetic-v1',userId:1,permissions:{moderation:mode==='allowed'}})});
 render(<MemoryRouter><StagingAdminShell/></MemoryRouter>);
 if(mode==='allowed'){await screen.findByRole('button',{name:'Catalog'});select('Catalog');}
 await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(['denied','allowed'].includes(mode)?1:0));
 expect(screen.queryByRole('button',{name:'Catalog'})!==null).toBe(mode==='allowed');expect(screen.queryByLabelText('Data source')!==null).toBe(mode==='allowed');
});
