import React, { lazy, Suspense, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  Link, MemoryRouter, Outlet, Route, Routes, matchPath, matchRoutes,
  useLocation, useNavigate, useNavigationType, useParams, useSearchParams,
} from 'react-router';
import ProtectedGuard from './components/ProtectedGuard';
import { PageLoading, RouteErrorBoundary } from './components/RouteFeedback';

// Only the synthetic identity is stubbed. Routing and the access guard are real.
jest.mock('./context/AuthContext', () => ({
  useAuth: () => ({ user: null, loading: false, isEmailVerificationPending: false }),
}));

function Layout() {
  const [draft, setDraft] = useState('');
  const location = useLocation(), navigate = useNavigate(), kind = useNavigationType();
  return <>
    <header>
      <input aria-label="Persistent draft" value={draft} onChange={e => setDraft(e.target.value)} />
      <button onClick={() => navigate(-1)}>Back</button>
      <button onClick={() => navigate(1)}>Forward</button>
    </header>
    <output data-testid="location">{location.pathname + location.search}</output>
    <output data-testid="kind">{kind}</output>
    <output data-testid="state">{JSON.stringify(location.state)}</output>
    <Outlet />
  </>;
}

async function click(name: string) {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
}

test('nested Outlet retains layout state, parameters and route-relative navigation', async () => {
  function Details() {
    const { id } = useParams(), [query, setQuery] = useSearchParams();
    return <>
      <p>Project: {id}</p><output data-testid="query">{query.get('q')}</output>
      <button onClick={() => setQuery({ q: 'a/b & Ω' })}>Change query</button>
      <Link to=".." state={{ from: 'details' }}>Project index</Link>
    </>;
  }
  render(<MemoryRouter initialEntries={['/projects/synthetic/details?q=initial']}>
    <Routes><Route element={<Layout />}>
      <Route path="/projects/:id" element={<Outlet />}>
        <Route index element={<p>Project index page</p>} />
        <Route path="details" element={<Details />} />
      </Route>
    </Route></Routes>
  </MemoryRouter>);
  expect(screen.getByText('Project: synthetic')).toBeVisible();
  expect(screen.getByTestId('query')).toHaveTextContent('initial');
  const draft = screen.getByRole('textbox', { name: 'Persistent draft' });
  fireEvent.change(draft, { target: { value: 'keep synthetic draft' } });
  await click('Change query');
  expect(screen.getByTestId('query')).toHaveTextContent('a/b & Ω');
  const url = new URL(screen.getByTestId('location').textContent!, 'https://fixture.invalid');
  expect(url.pathname).toBe('/projects/synthetic/details');
  expect(url.searchParams.get('q')).toBe('a/b & Ω');
  await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Project index' })); });
  expect(await screen.findByText('Project index page')).toBeVisible();
  expect(screen.getByTestId('location')).toHaveTextContent(/^\/projects\/synthetic$/);
  expect(screen.getByTestId('state')).toHaveTextContent('{"from":"details"}');
  expect(screen.getByRole('textbox', { name: 'Persistent draft' })).toBe(draft);
  expect(draft).toHaveValue('keep synthetic draft');
});

test('actual anonymous guard redirects with replace and removes private entry from history', async () => {
  render(<MemoryRouter initialEntries={['/safe', '/profile']} initialIndex={1}>
    <Routes><Route element={<Layout />}>
      <Route path="/safe" element={<p>Safe previous page</p>} />
      <Route element={<ProtectedGuard />}>
        <Route path="/profile" element={<p>Private fixture must not render</p>} />
      </Route>
      <Route path="/register" element={<p>Registration destination</p>} />
    </Route></Routes>
  </MemoryRouter>);
  expect(await screen.findByText('Registration destination')).toBeVisible();
  expect(screen.getByTestId('kind')).toHaveTextContent('REPLACE');
  expect(screen.queryByText('Private fixture must not render')).toBeNull();
  await click('Back');
  expect(await screen.findByText('Safe previous page')).toBeVisible();
  expect(screen.getByTestId('kind')).toHaveTextContent('POP');
});

test('push, back and forward preserve search and location state', async () => {
  render(<MemoryRouter initialEntries={['/history/a']}>
    <Routes><Route element={<Layout />}>
      <Route path="/history/a" element={<Link to="/history/b?tab=one" state={{ synthetic: true }}>Next page</Link>} />
      <Route path="/history/b" element={<p>History destination</p>} />
    </Route></Routes>
  </MemoryRouter>);
  await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Next page' })); });
  expect(await screen.findByText('History destination')).toBeVisible();
  expect(screen.getByTestId('kind')).toHaveTextContent('PUSH');
  expect(screen.getByTestId('state')).toHaveTextContent('{"synthetic":true}');
  await click('Back');
  expect(await screen.findByRole('link', { name: 'Next page' })).toBeVisible();
  expect(screen.getByTestId('location')).toHaveTextContent(/^\/history\/a$/);
  await click('Forward');
  expect(await screen.findByText('History destination')).toBeVisible();
  expect(screen.getByTestId('location')).toHaveTextContent('/history/b?tab=one');
  expect(screen.getByTestId('state')).toHaveTextContent('{"synthetic":true}');
  expect(screen.getByTestId('kind')).toHaveTextContent('POP');
});

test('wildcard fallback renders without silently rewriting the unknown URL', () => {
  render(<MemoryRouter initialEntries={['/unknown/synthetic?from=test']}>
    <Routes><Route element={<Layout />}>
      <Route path="/known" element={<p>Known page</p>} />
      <Route path="*" element={<p>Safe wildcard fallback</p>} />
    </Route></Routes>
  </MemoryRouter>);
  expect(screen.getByText('Safe wildcard fallback')).toBeVisible();
  expect(screen.getByTestId('location')).toHaveTextContent('/unknown/synthetic?from=test');
  expect(screen.queryByText('Known page')).toBeNull();
});

test.each([0, 16, 128, 512])('bounded trailing-slash matching preserves parameters and rejects extra segments: %i', length => {
  // Bounded functional regression, not an exploitation or complexity benchmark.
  const path = '/users/synthetic' + '/'.repeat(length);
  expect(matchPath('/users/:id', path)?.params.id).toBe('synthetic');
  expect(matchRoutes([{ path: '/users/:id' }], path)?.[0].params.id).toBe('synthetic');
  expect(matchPath('/users/:id', path + '/extra')).toBeNull();
  expect(matchRoutes([{ path: '/users/:id' }], path + '/extra')).toBeNull();
});

test('real Router lazy pending/success and navigation preserve the healthy header state', async () => {
  let resolvePage!: (value: { default: React.ComponentType }) => void;
  const page = new Promise<{ default: React.ComponentType }>(resolve => { resolvePage = resolve; });
  const PendingPage = lazy(() => page);
  function Harness() {
    const location = useLocation(), [draft, setDraft] = useState('');
    return <>
      <header>
        <input aria-label="Header draft" value={draft} onChange={e => setDraft(e.target.value)} />
        <Link to="/healthy">Healthy route</Link>
      </header>
      <RouteErrorBoundary lang="en" resetKey={location.key}>
        <Suspense fallback={<PageLoading lang="en" />}>
          <Routes>
            <Route path="/pending" element={<PendingPage />} />
            <Route path="/healthy" element={<p>Healthy destination</p>} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </>;
  }
  render(<MemoryRouter initialEntries={['/pending']}><Harness /></MemoryRouter>);
  const header = screen.getByRole('banner');
  expect(screen.getByRole('status')).toHaveTextContent('Loading page...');
  fireEvent.change(screen.getByRole('textbox', { name: 'Header draft' }), { target: { value: 'retained' } });
  await act(async () => { resolvePage({ default: () => <p>Lazy destination</p> }); });
  expect(await screen.findByText('Lazy destination')).toBeVisible();
  expect(screen.queryByRole('status')).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Healthy route' })); });
  expect(await screen.findByText('Healthy destination')).toBeVisible();
  expect(screen.getByRole('banner')).toBe(header);
  expect(screen.getByRole('textbox', { name: 'Header draft' })).toHaveValue('retained');
  expect(screen.queryByRole('alert')).toBeNull();
});
