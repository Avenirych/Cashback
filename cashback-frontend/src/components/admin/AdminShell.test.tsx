import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminShell from './AdminShell';
import { adminMessages } from '../../admin/adminMessages';
import { deniedCapabilities } from '../../admin/contracts';
let mockAuth:any, mockLang='en';
jest.mock('../../context/AuthContext',()=>({useAuth:()=>mockAuth}));
jest.mock('../../context/LanguageContext',()=>({useLang:()=>({lang:mockLang})}));
jest.mock('../FunctionalStagingGate',()=>({...jest.requireActual('../FunctionalStagingGate'),functionalStagingBuild:true}));
jest.mock('../../pages/ModerationCenter',()=>({__esModule:true,default:()=> <p>Confirmed moderation component</p>}));
beforeEach(()=>{mockLang='en';mockAuth={user:null,token:null,loading:false};global.fetch=jest.fn();});
const empty={load:async()=>[]};
function select(name:string){fireEvent.click(screen.getByRole('button',{name}));}
test.each(['ru','en','de','fr'])('six localized sections, default deny and unavailable data (%s)',async lang=>{
 mockLang=lang;const t=adminMessages(lang);render(<AdminShell catalogProvider={empty}/>);
 for(const label of t.sections)expect(screen.getByRole('button',{name:label})).toBeVisible();
 await screen.findByText(t.empty);expect(screen.getByText(t.unknown)).toBeVisible();
 select(t.sections[1]);expect(screen.getByText(t.denied)).toBeVisible();
 for(const i of [2,5]){select(t.sections[i]);expect(screen.getByText(t.unavailable)).toBeVisible();expect(screen.queryByText('0')).toBeNull();}
 expect(fetch).not.toHaveBeenCalled();expect(deniedCapabilities.moderation).toBe(false);
});
test('confirmed zero has source/time; errors are safe and retry is read-only',async()=>{
 const provider={load:jest.fn().mockRejectedValueOnce(Error('secret')).mockResolvedValue([])};
 render(<AdminShell catalogProvider={provider}/>);expect(screen.getByRole('status')).toBeVisible();
 expect(await screen.findByRole('alert')).not.toHaveTextContent('secret');select('Retry');
 expect(await screen.findByText('0')).toBeVisible();expect(screen.getByText('CatalogProvider')).toBeVisible();
 expect(document.querySelector('time')?.getAttribute('datetime')).toMatch(/^\d{4}-/);expect(fetch).not.toHaveBeenCalled();
});
test('catalog and partners reuse demo providers without writes',async()=>{
 render(<AdminShell/>);await screen.findByText('100');select('Catalog');
 await waitFor(()=>expect(screen.getAllByRole('listitem')).toHaveLength(100));
 select('Partners');await waitFor(()=>expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0));
 expect(fetch).not.toHaveBeenCalled();expect(screen.queryByRole('button',{name:/buy|purchase/i})).toBeNull();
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
 if(mode==='ordinary'||mode==='unverified')expect(fetch).not.toHaveBeenCalled();
});
