import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { AppRoutes } from './App';
import { LanguageProvider } from './context/LanguageContext';
import { translations } from './i18n';

let mockAuth: any;
var mockStaging = false;
jest.mock('./components/FunctionalStagingGate', () => {
  const previous = [process.env.REACT_APP_STAGING, process.env.REACT_APP_STAGING_WORKFLOWS];
  process.env.REACT_APP_STAGING = 'true'; process.env.REACT_APP_STAGING_WORKFLOWS = 'synthetic-v1';
  const actual = jest.requireActual('./components/FunctionalStagingGate');
  previous.forEach((value, i) => { const key = ['REACT_APP_STAGING', 'REACT_APP_STAGING_WORKFLOWS'][i]; if (value === undefined) delete process.env[key]; else process.env[key] = value; });
  return { ...actual, __esModule: true, get functionalStagingBuild() { return mockStaging; } };
});
jest.mock('./context/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('./pages/Profile', () => () => <h1>Private profile fixture</h1>);
jest.mock('./pages/VerifyEmail', () => () => <h1>Email verification fixture</h1>);
jest.mock('./pages/Register', () => () => <h1>Registration fixture</h1>);

function Location() {
  const location = useLocation();
  return <output data-testid="route">{location.pathname + location.search}</output>;
}
beforeEach(() => {
  mockStaging = false;
  localStorage.clear(); sessionStorage.clear(); localStorage.setItem('lang', 'en');
  mockAuth = { user: null, forumUser: null, loading: false, isEmailVerificationPending: false, logout: jest.fn() };
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => [] } as Response);
});
afterEach(() => jest.restoreAllMocks());
async function open(path: string) {
  await act(async () => {
    render(routeTree(path));
  });
}

test.each([
  ['en', 'Page not found', 'Go to home page'],
  ['ru', 'Страница не найдена', 'На главную'],
  ['de', 'Seite nicht gefunden', 'Zur Startseite'],
  ['fr', 'Page introuvable', 'Retour à l’accueil'],
])('unknown URL has localized 404 and working home navigation: %s', async (lang, title, home) => {
  localStorage.setItem('lang', lang);
  await open('/missing/nested?synthetic=1');
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
  expect(screen.getByRole('main')).toBeInTheDocument();
  expect(screen.getByTestId('route')).toHaveTextContent('/missing/nested?synthetic=1');
  const link = screen.getByRole('link', { name: home });
  expect(link).toHaveAttribute('href', '/');
  await act(async () => { fireEvent.click(link); });
  expect(screen.getByTestId('route')).toHaveTextContent(/^\/$/);
  expect(screen.queryByRole('heading', { name: title })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: translations[lang.toUpperCase() as keyof typeof translations].title })).toBeVisible();
});

test.each(['/', '/welcome'])('Welcome remains available on %s', async path => {
  await open(path);
  expect(screen.getByRole('button', { name: 'Go shopping' })).toBeEnabled();
  expect(screen.queryByText('404')).not.toBeInTheDocument();
});
test('header information link resolves to its registered page', async () => {
  await open('/missing');
  await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'About us' })); });
  expect(screen.getByTestId('route')).toHaveTextContent(/^\/about$/);
  expect(screen.queryByText('404')).not.toBeInTheDocument();
});
test('unknown private-looking path does not activate a protected page', async () => {
  await open('/profile/unknown');
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  expect(screen.queryByText('Private profile fixture')).not.toBeInTheDocument();
});
test('anonymous profile access redirects to registration', async () => {
  await open('/profile');
  expect(screen.getByTestId('route')).toHaveTextContent(/^\/register$/);
  expect(screen.getByText('Registration fixture')).toBeVisible();
  expect(screen.queryByText('Private profile fixture')).not.toBeInTheDocument();
});
test('unverified profile access redirects to email verification', async () => {
  mockAuth.user = { id: 1, name: 'Synthetic', email: 'fixture@example.invalid', email_verified: false };
  await open('/profile');
  expect(screen.getByTestId('route')).toHaveTextContent(/^\/verify-email$/);
  expect(screen.getByText('Email verification fixture')).toBeVisible();
  expect(screen.queryByText('Private profile fixture')).not.toBeInTheDocument();
});
test('verified identity retains profile access', async () => {
  mockAuth.user = { id: 1, name: 'Synthetic', email: 'fixture@example.invalid', email_verified: true };
  await open('/profile');
  expect(screen.getByText('Private profile fixture')).toBeVisible();
});
test('pending authentication does not expose profile or redirect prematurely', async () => {
  mockAuth.loading = true;
  await open('/profile');
  expect(screen.getByTestId('route')).toHaveTextContent(/^\/profile$/);
  expect(screen.queryByText('Private profile fixture')).not.toBeInTheDocument();
  expect(screen.queryByText('Registration fixture')).not.toBeInTheDocument();
});

function routeTree(path = '/admin') {
  return <MemoryRouter initialEntries={[path]}><LanguageProvider><AppRoutes /><Location /></LanguageProvider></MemoryRouter>;
}
const adminUser = { id: 7, name: 'Synthetic', email: 'fixture@example.invalid', email_verified: true };
const access = (moderation = true) => ({ profile: 'synthetic-v1', userId: 7, permissions: { moderation } });
const response = (payload: unknown) => ({ ok: true, json: async () => payload });
function adminSession() { mockStaging = true; mockAuth = { ...mockAuth, user: adminUser, token: 'synthetic-session' }; }
const protectedCalls = () => (fetch as jest.Mock).mock.calls.filter(([url]) => /moderation\/(mine|queue)/.test(String(url)));

test('production direct admin URL is unavailable even for a synthetic moderator', async () => {
  mockAuth = { ...mockAuth, user: adminUser, token: 'synthetic-session' };
  await open('/admin');
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  expect((fetch as jest.Mock).mock.calls.some(([url]) => String(url).includes('staging-access'))).toBe(false);
});
test.each(['anonymous','member','unverified','denied','unknown'])('direct admin URL denies %s without protected reads', async mode => {
  adminSession();
  if(mode==='anonymous')mockAuth={...mockAuth,user:null,token:null};
  if(mode==='member')mockAuth={...mockAuth,user:{...adminUser,email:'ordinary@example.com'}};
  if(mode==='unverified')mockAuth={...mockAuth,user:{...adminUser,email_verified:false}};
  (fetch as jest.Mock).mockResolvedValue(mode==='unknown'?response({}):response(access(false)));
  await open('/admin');
  expect(screen.queryByRole('navigation',{name:'Administration'})).toBeNull();
  expect(protectedCalls()).toHaveLength(0);
  expect(screen.queryByRole('link',{name:'Administration'})).toBeNull();
});
test('server-confirmed staging moderator sees shell; queue waits for its own access check', async () => {
  adminSession();(fetch as jest.Mock).mockResolvedValue(response(access()));
  await open('/admin');
  expect(await screen.findByRole('navigation',{name:'Administration'})).toBeVisible();
  expect(protectedCalls()).toHaveLength(0);
  expect((fetch as jest.Mock).mock.calls.some(([url,init])=>String(url).endsWith('/forum/staging-access')&&init.cache==='no-store'&&init.headers.Authorization==='Bearer synthetic-session')).toBe(true);
});
test.each(['logout','rotation','loading','user'])('admin session %s closes shell immediately and aborts old access', async mode => {
  adminSession();(fetch as jest.Mock).mockResolvedValue(response(access()));
  const view=render(routeTree());await screen.findByRole('navigation',{name:'Administration'});
  (fetch as jest.Mock).mockImplementation(()=>new Promise(()=>{}));
  if(mode==='logout')mockAuth={...mockAuth,user:null,token:null};
  if(mode==='rotation')mockAuth={...mockAuth,token:'rotated'};
  if(mode==='loading')mockAuth={...mockAuth,loading:true};
  if(mode==='user')mockAuth={...mockAuth,user:{...adminUser,id:8}};
  view.rerender(routeTree());
  expect(screen.queryByRole('navigation',{name:'Administration'})).toBeNull();
  expect(protectedCalls()).toHaveLength(0);
  view.unmount();
});
test('late permission from old session cannot reopen admin; revoked replacement is denied', async () => {
  adminSession();let resolve!:(value:any)=>void;
  (fetch as jest.Mock).mockReturnValue(new Promise(r=>{resolve=r;}));
  const view=render(routeTree());
  await waitFor(()=>expect((fetch as jest.Mock).mock.calls.some(([url])=>String(url).endsWith('/staging-access'))).toBe(true));
  const oldSignal=(fetch as jest.Mock).mock.calls.find(([url])=>String(url).endsWith('/staging-access'))![1].signal;
  mockAuth={...mockAuth,token:'rotated'};(fetch as jest.Mock).mockResolvedValue(response(access(false)));
  view.rerender(routeTree());expect(oldSignal.aborted).toBe(true);
  await act(async()=>resolve(response(access())));
  expect(screen.queryByRole('navigation',{name:'Administration'})).toBeNull();expect(protectedCalls()).toHaveLength(0);
});
