import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { AppRoutes } from './App';
import { LanguageProvider } from './context/LanguageContext';
import { translations } from './i18n';

let mockAuth: any;
jest.mock('./context/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('./pages/Profile', () => () => <h1>Private profile fixture</h1>);
jest.mock('./pages/VerifyEmail', () => () => <h1>Email verification fixture</h1>);
jest.mock('./pages/Register', () => () => <h1>Registration fixture</h1>);

function Location() {
  const location = useLocation();
  return <output data-testid="route">{location.pathname + location.search}</output>;
}
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); localStorage.setItem('lang', 'en');
  mockAuth = { user: null, forumUser: null, loading: false, isEmailVerificationPending: false, logout: jest.fn() };
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => [] } as Response);
});
afterEach(() => jest.restoreAllMocks());
async function open(path: string) {
  await act(async () => {
    render(<MemoryRouter initialEntries={[path]}><LanguageProvider><AppRoutes /><Location /></LanguageProvider></MemoryRouter>);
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
