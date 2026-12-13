import React from 'react';
import {render,screen,act,fireEvent,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router';
import Profile, {getMessages} from './Profile';
let mockAuth:any;
let mockLang='en';
jest.mock('../context/AuthContext',()=>({useAuth:()=>mockAuth}));
jest.mock('../context/LanguageContext',()=>({useLang:()=>({lang:mockLang})}));
jest.mock('../components/MarketingPreferencesPanel',()=>()=>null);
jest.mock('./PasswordRecovery',()=>()=>null);
const user={id:1,name:'Saved',email:'synthetic@example.invalid',balance:12};
const tree=()=> <MemoryRouter><Profile/></MemoryRouter>;
const success=(data=user)=>({ok:true,json:async()=>data});
function deferred(){let resolve!:(value:any)=>void;const promise=new Promise<any>(r=>{resolve=r;});return {promise,resolve};}
beforeEach(()=>{localStorage.clear();mockLang='en';mockAuth={user,token:'session-a',loading:false,logout:jest.fn()};global.fetch=jest.fn() as any;});
test('initial loading labels saved data and success shows current data',async()=>{
 const pending=deferred();(fetch as jest.Mock).mockReturnValue(pending.promise);render(tree());
 expect(screen.getByText('Updating your profile…')).toBeInTheDocument();
 expect(screen.getByText(/Saved profile data/)).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Retry'})).toBeDisabled();
 await act(async()=>pending.resolve(success({...user,name:'Current'})));
 expect(screen.getByTestId('profile-name')).toHaveTextContent('Current');
 expect(screen.queryByText(/Saved profile data/)).not.toBeInTheDocument();
});
test.each([401,403,500])('HTTP %s is safe, stale and does not change auth policy',async status=>{
 (fetch as jest.Mock).mockResolvedValue({ok:false,status,json:async()=>({message:'private raw error'})});render(tree());
 expect(await screen.findByRole('alert')).toHaveTextContent('We could not update your profile');
 expect(screen.getByText(/Saved profile data/)).toBeInTheDocument();
 expect(screen.getByTestId('profile-name')).toHaveTextContent('Saved');
 expect(screen.queryByText(/private raw error/)).not.toBeInTheDocument();expect(mockAuth.logout).not.toHaveBeenCalled();
});
test('network failure, failed retry and single-flight successful retry',async()=>{
 (fetch as jest.Mock).mockRejectedValue(Error('private diagnostics'));render(tree());await screen.findByRole('alert');
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));await screen.findByRole('alert');expect(fetch).toHaveBeenCalledTimes(2);
 const pending=deferred();(fetch as jest.Mock).mockReturnValue(pending.promise);
 const retry=screen.getByRole('button',{name:'Retry'});fireEvent.click(retry);fireEvent.click(retry);
 expect(fetch).toHaveBeenCalledTimes(3);expect(retry).toBeDisabled();
 await act(async()=>pending.resolve(success({...user,name:'Recovered'})));
 expect(screen.getByTestId('profile-name')).toHaveTextContent('Recovered');expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
test('session change aborts old request and ignores its late response',async()=>{
 const old=deferred(),next=deferred();(fetch as jest.Mock).mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
 const view=render(tree()),signal=(fetch as jest.Mock).mock.calls[0][1].signal;
 mockAuth={...mockAuth,user:{...user,id:2,name:'Second'},token:'session-b'};view.rerender(tree());
 expect(signal.aborted).toBe(true);expect(screen.getByTestId('profile-name')).toHaveTextContent('Second');
 await act(async()=>old.resolve(success({...user,name:'Leaked'})));
 expect(screen.getByTestId('profile-name')).toHaveTextContent('Second');
 await act(async()=>next.resolve(success({...user,id:2,name:'Current second'})));
 expect(screen.getByTestId('profile-name')).toHaveTextContent('Current second');
});
test('same-user token replacement does not reuse fresh data from old token',async()=>{
 (fetch as jest.Mock).mockResolvedValueOnce(success({...user,name:'Old fresh'}));const view=render(tree());
 await waitFor(()=>expect(screen.getByTestId('profile-name')).toHaveTextContent('Old fresh'));
 const next=deferred();(fetch as jest.Mock).mockReturnValue(next.promise);mockAuth={...mockAuth,token:'new-token'};view.rerender(tree());
 expect(screen.getByTestId('profile-name')).toHaveTextContent('Saved');
 await act(async()=>next.resolve(success({...user,name:'New fresh'})));
 expect(screen.getByTestId('profile-name')).toHaveTextContent('New fresh');
});
test.each(['logout','unmount'])('%s aborts and ignores a late response',async mode=>{
 const pending=deferred();(fetch as jest.Mock).mockReturnValue(pending.promise);const view=render(tree()),signal=(fetch as jest.Mock).mock.calls[0][1].signal;
 if(mode==='logout'){mockAuth={...mockAuth,user:null,token:null};view.rerender(tree());}else view.unmount();
 expect(signal.aborted).toBe(true);await act(async()=>pending.resolve(success({...user,name:'Late'})));
 expect(screen.queryByText('Late')).not.toBeInTheDocument();if(mode==='logout')expect(screen.getByRole('link',{name:getMessages('en').login})).toBeInTheDocument();
});
test('response for a different user is rejected',async()=>{
 (fetch as jest.Mock).mockResolvedValue(success({...user,id:99,name:'Other'}));render(tree());
 await screen.findByRole('alert');expect(screen.getByTestId('profile-name')).toHaveTextContent('Saved');
});
test.each(['ru','de','fr'])('%s provides localized error and retry',async lang=>{
 mockLang=lang;(fetch as jest.Mock).mockRejectedValue(Error('private'));render(tree());
 const alert=await screen.findByRole('alert');expect(alert.textContent).not.toContain('We could not');
 expect(screen.getByRole('button',{name:lang==='ru'?'Повторить':lang==='de'?'Erneut versuchen':'Réessayer'})).toBeEnabled();
});
