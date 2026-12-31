import React from 'react';
import {act,render,screen,fireEvent,waitFor} from '@testing-library/react';
import {Link, MemoryRouter, Route, Routes, useLocation} from 'react-router';
import VerifyEmail from './VerifyEmail';
import Register from './Register';
import * as mailbox from '../localTestMailbox';
import {clearDraft, saveDraft} from '../utils/registrationDraft';
import {useAuth} from '../context/AuthContext';
jest.mock('../context/AuthContext',()=>({useAuth:jest.fn()}));
// Decorative animation is outside the authentication contract and owns real timers.
jest.mock('../components/MoneyTree',()=>()=>null);
const mockUseAuth=useAuth as jest.Mock;
let auth:any;
afterEach(()=>{clearDraft();jest.restoreAllMocks();});
beforeEach(()=>{sessionStorage.clear();auth={user:{id:1,email:'buyer@example.test',email_verified:false},loading:false,register:jest.fn(),verifyEmail:jest.fn().mockResolvedValue(undefined),resendVerification:jest.fn().mockResolvedValue({message:'generic'}),checkVerification:jest.fn().mockResolvedValue(false)};mockUseAuth.mockImplementation(()=>auth);});
function verify(url='/verify-email?token='+ 'a'.repeat(64)){return render(<MemoryRouter initialEntries={[url]}><VerifyEmail lang="ru" /></MemoryRouter>);}

function CatalogDestination(){const l=useLocation();return <p>{l.pathname+l.search}</p>;}
function continuation(lang='en') {return <MemoryRouter initialEntries={['/register?next='+encodeURIComponent('/shop?product=42')]}><Routes>
 <Route path='/register' element={<><Register lang={lang} onLangChange={()=>{}}/><Link to={'/verify-email?token='+'a'.repeat(64)}>Open confirmation</Link></>}/>
 <Route path='/verify-email' element={<VerifyEmail lang={lang}/>}/><Route path='/shop' element={<CatalogDestination/>}/>
 </Routes></MemoryRouter>;}
test.each([['ru','Вернуться к выбранному товару'],['en','Return to selected product'],['de','Zum ausgewählten Produkt'],['fr','Revenir au produit sélectionné']])('%s registration keeps profile primary and offers explicit catalog continuation',async(lang,label)=>{
 auth.user={...auth.user,email_verified:true};render(continuation(lang));expect(screen.getByRole('link',{name:label})).toHaveAttribute('href','/shop?product=42');expect(screen.getByRole('link',{name:/profile|профиль|Profil/i})).toBeInTheDocument();fireEvent.click(screen.getByRole('link',{name:label}));await screen.findByText('/shop?product=42');
});
test('pending registration continues through actual verification component, without storing return credentials',async()=>{
 auth.token='pending-fixture';auth.verifyEmail.mockImplementation(async()=>{auth={...auth,token:'verified-fixture',user:{...auth.user,email_verified:true}};});
 render(continuation());expect(screen.queryByText('Return to selected product')).toBeNull();fireEvent.click(screen.getByText('Open confirmation'));
 await screen.findByText('Email verified!');expect(screen.getByRole('link',{name:/profile|профиль|Profil/i})).toBeInTheDocument();fireEvent.click(screen.getByRole('link',{name:'Return to selected product'}));await screen.findByText('/shop?product=42');expect(sessionStorage.getItem('cashback_post_auth_next')).toBeNull();
});
test('account replacement and late verification cannot restore the previous destination',async()=>{
 let finish!:()=>void;auth.token='old-fixture';auth.verifyEmail.mockImplementation(()=>new Promise<void>(r=>{finish=r;}));
 const view=render(continuation());fireEvent.click(screen.getByText('Open confirmation'));await waitFor(()=>expect(auth.verifyEmail).toHaveBeenCalled());
 auth={...auth,token:'replacement-fixture',user:{id:2,email:'other@example.test',email_verified:false}};view.rerender(continuation());
 finish();await screen.findByRole('alert');expect(screen.queryByText('Return to selected product')).toBeNull();
});

test('late manual verification cannot publish success after account replacement',async()=>{
 auth.token='pending-fixture';auth.verifyEmail.mockRejectedValue(Error('expired'));
 const view=render(continuation());fireEvent.click(screen.getByText('Open confirmation'));await screen.findByRole('alert');
 let finish!:(value:boolean)=>void;auth.checkVerification.mockImplementation(()=>new Promise<boolean>(resolve=>{finish=resolve;}));
 fireEvent.click(screen.getByRole('button',{name:'Check email'}));await waitFor(()=>expect(finish).toBeDefined());
 auth={...auth,token:'other-fixture',user:{id:2,email:'other@example.test',email_verified:false}};view.rerender(continuation());
 await act(async()=>finish(true));expect(screen.queryByText('Email verified!')).toBeNull();expect(screen.queryByText('Return to selected product')).toBeNull();
});
test('valid link verifies once under StrictMode and provides real profile link',async()=>{render(<React.StrictMode><MemoryRouter initialEntries={['/verify-email?token='+ 'a'.repeat(64)]}><VerifyEmail lang="ru"/></MemoryRouter></React.StrictMode>);await screen.findByText('Электронная почта подтверждена!');expect(auth.verifyEmail).toHaveBeenCalledTimes(1);expect(screen.getByRole('link',{name:'Перейти в профиль'})).toHaveAttribute('href','/profile');});
test('invalid/expired/reused response never grants profile and allows resend',async()=>{auth.verifyEmail.mockRejectedValue(new Error('invalid'));verify();await screen.findByRole('alert');expect(screen.queryByText('Электронная почта подтверждена!')).not.toBeInTheDocument();fireEvent.change(screen.getByLabelText('Электронная почта'),{target:{value:'buyer@example.test'}});fireEvent.click(screen.getByText('Отправить письмо ещё раз'));await waitFor(()=>expect(auth.resendVerification).toHaveBeenCalledWith('buyer@example.test'));});
test('original registration tab checks server and only then shows verified state',async()=>{const view=render(<MemoryRouter><Register lang="RU" onLangChange={()=>{}} /></MemoryRouter>);fireEvent.click(screen.getByText('Проверить подтверждение'));await screen.findByText(/Почта ещё не подтверждена/);expect(screen.queryByText('Электронная почта подтверждена!')).not.toBeInTheDocument();auth.user={...auth.user,email_verified:true};auth.checkVerification.mockResolvedValue(true);fireEvent.click(screen.getByText('Проверить подтверждение'));await waitFor(()=>expect(auth.checkVerification).toHaveBeenCalledTimes(2));view.rerender(<MemoryRouter><Register lang="RU" onLangChange={()=>{}} /></MemoryRouter>);expect(screen.getByText('Электронная почта подтверждена!')).toBeInTheDocument();expect(screen.getByRole('link',{name:'Перейти в профиль'})).toHaveAttribute('href','/profile');expect(screen.queryByText(/Mailpit/)).not.toBeInTheDocument();});
test('failed server check never declares success',async()=>{auth.checkVerification.mockRejectedValue(new Error('offline'));verify('/verify-email');fireEvent.click(screen.getByText('Проверить почту'));await screen.findByText(/Не удалось выполнить запрос/);expect(screen.queryByText('Электронная почта подтверждена!')).not.toBeInTheDocument();});

test('pending registration prominently exposes local test inbox only with exact development guard',()=>{
 const guard=jest.spyOn(mailbox,'localTestMailboxEnabled').mockReturnValue(true);
 const view=render(<MemoryRouter><Register lang="RU" onLangChange={()=>{}} /></MemoryRouter>);
 expect(screen.getByRole('heading',{name:'Подтвердите электронную почту'})).toBeInTheDocument();
 expect(screen.getByRole('link',{name:'Проверить почту'})).toHaveAttribute('href','http://127.0.0.1:8036/');
 expect(screen.getByText(/не приходят в ваш обычный ящик/)).toBeInTheDocument();
 guard.mockReturnValue(false);view.rerender(<MemoryRouter><Register lang="RU" onLangChange={()=>{}} /></MemoryRouter>);
 expect(screen.queryByRole('link',{name:'Проверить почту'})).not.toBeInTheDocument();guard.mockRestore();
});
test.each([
 ['development','http://localhost:3004','http://127.0.0.1:3006',true],
 ['production','http://localhost:3004','http://127.0.0.1:3006',false],
 ['test','http://localhost:3004','http://127.0.0.1:3006',false],
 ['development','http://localhost:3003','http://127.0.0.1:3006',false],
 ['development','https://cashback.example','http://127.0.0.1:3006',false],
 ['development','http://localhost:3004','http://localhost:3001',false],
])('mailbox guard fails closed: %s %s %s', (mode,origin,api,expected)=>expect(mailbox.localTestMailboxEnabled(mode as any,origin as string,api as string)).toBe(expected));

test('successful form submission switches immediately to prominent confirmation instructions',async()=>{
 auth.user=null;auth.register.mockResolvedValue({verification_email_sent:true});
 const guard=jest.spyOn(mailbox,'localTestMailboxEnabled').mockReturnValue(true);
 saveDraft({firstName:'Test',lastName:'Buyer',phone:'02079460123',email:'buyer@example.test',country:'GB'});
 render(<MemoryRouter><Register lang="RU" onLangChange={()=>{}} /></MemoryRouter>);
 fireEvent.change(screen.getByLabelText('Пароль'),{target:{value:'Synthetic-password8!'}});
 const confirmations=screen.getAllByRole('checkbox',{hidden:true});
 for (const id of ['age-confirmed','terms','privacy-acknowledged']) fireEvent.click(confirmations.find(input=>input.getAttribute('id')===id)!);
 const submit=screen.getByRole('button',{name:'Регистрация',hidden:true});expect(submit).toBeVisible();fireEvent.click(submit);
 await screen.findByRole('heading',{name:'Подтвердите электронную почту'});
 expect(auth.register).toHaveBeenCalledWith({name:'Test Buyer',firstName:'Test',lastName:'Buyer',phone_e164:'+442079460123',email:'buyer@example.test',password:'Synthetic-password8!'});
 expect(screen.getByText(/Мы отправили ссылку для подтверждения/)).toBeInTheDocument();
 expect(screen.getByRole('link',{name:'Проверить почту'})).toBeInTheDocument();
 expect(screen.queryByText('Электронная почта подтверждена!')).not.toBeInTheDocument();guard.mockRestore();
});
