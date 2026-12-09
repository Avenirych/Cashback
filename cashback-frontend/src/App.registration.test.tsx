import React from 'react';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import App from './App';
import {translations} from './i18n';

const originalDemo = process.env.REACT_APP_DEMO_ONLY;
const originalReviews = process.env.REACT_APP_LOCAL_DEMO_REVIEWS;
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); localStorage.setItem('lang','ru');
  process.env.REACT_APP_DEMO_ONLY = 'true';
  process.env.REACT_APP_LOCAL_DEMO_REVIEWS = 'false';
  jest.spyOn(global, 'fetch').mockResolvedValue({ok:true, json:async()=>[], text:async()=>'[]'} as Response);
});
afterEach(() => {
  jest.restoreAllMocks();
  if (originalDemo === undefined) delete process.env.REACT_APP_DEMO_ONLY;
  else process.env.REACT_APP_DEMO_ONLY = originalDemo;
  if (originalReviews === undefined) delete process.env.REACT_APP_LOCAL_DEMO_REVIEWS;
  else process.env.REACT_APP_LOCAL_DEMO_REVIEWS = originalReviews;
});
async function open(path: string) {
  window.history.replaceState({}, '', path);
  let view!: ReturnType<typeof render>;
  // Include the render that starts lazy route work in the async boundary.
  // Callers still assert the actual destination UI after it settles.
  await act(async () => { view = render(<App/>); });
  return view;
}
function expectRegistration() {
  for (const id of ['firstName','lastName','email','phone','password','age-confirmed','terms','privacy-acknowledged','marketing-requested']) {
    expect(document.getElementById(id)).toBeInTheDocument();
  }
  expect(document.querySelector('form')).toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Демонстрационный режим'})).not.toBeInTheDocument();
  expect(window.location.pathname).toBe('/register');
}

test.each(['RU','EN','DE','FR'] as const)('direct registration renders the real form in demo preview: %s', async lang => {
  localStorage.setItem('lang',lang.toLowerCase()); await open('/register'); await waitFor(expectRegistration);
  expect(screen.getByText(translations[lang].registrationLegal.age)).toBeInTheDocument();
});
test('a fresh mount at the same URL preserves route selection', async () => {
  const view = await open('/register'); await waitFor(expectRegistration); view.unmount();
  await open('/register'); await waitFor(expectRegistration);
});
test('forum -> header login -> registration renders the form without demo substitution', async () => {
  await open('/forum');
  await act(async () => {
    fireEvent.click(screen.getByRole('button',{name:'Вход / Регистрация'}));
  });
  expect(window.location.pathname).toBe('/login');
  const registrationLink = await screen.findByRole('link',{name:'Регистрация'});
  await act(async () => {
    fireEvent.click(registrationLink);
  });
  await waitFor(expectRegistration);
  await waitFor(()=>expect(global.fetch).toHaveBeenCalled());
  expect((global.fetch as jest.Mock).mock.calls.every(([,init]) => !init?.method || init.method === 'GET')).toBe(true);
});
test.each(['/forum/reviews/new'])('demo restrictions remain on %s', async path => {
  await open(path);
  expect(screen.getByRole('heading',{name:'Демонстрационный режим'})).toBeInTheDocument();
  expect(document.getElementById('firstName')).not.toBeInTheDocument();
  expect(window.location.pathname).toBe(path);
});
test('moderation policy is public in demo mode without activating moderation tools', async () => {
  await open('/forum/moderation');
  expect(screen.getByRole('heading',{name:'Модерация, уведомления и апелляции'})).toBeInTheDocument();
  expect(document.querySelectorAll('details')).toHaveLength(16);
  expect(screen.getByText('Инструменты модерации недоступны в демонстрационном режиме.')).toBeInTheDocument();
  expect(document.querySelector('textarea')).not.toBeInTheDocument();
  expect(window.location.pathname).toBe('/forum/moderation');
  expect((global.fetch as jest.Mock).mock.calls.some(([url])=>String(url).includes('/forum/moderation/'))).toBe(false);
});
test('protected profile still redirects anonymous visitors to registration', async () => {
  await open('/profile'); await waitFor(expectRegistration);
});
test('the normal non-demo registration route also remains available', async () => {
  process.env.REACT_APP_DEMO_ONLY = 'false'; await open('/register'); await waitFor(expectRegistration);
});
