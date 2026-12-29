import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminMessages } from '../../admin/adminMessages';
import { DirectoryUser, ReadResult, UserDirectoryProvider, UserPage, UserQuery, directoryUser, idFilter, readResult, unavailableUserDirectory, userPage, userQuery } from '../../admin/userDirectory';

type State<T> = ReadResult<T> | { status: 'loading' | 'error' };
function useRead<T>(load: (signal: AbortSignal) => Promise<ReadResult<T>>, validate: (data: unknown) => T) {
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState<{ load: typeof load; attempt: number; state: State<T> } | null>(null);
  useEffect(() => {
    const controller = new AbortController(); let alive = true;
    const publish = (state: State<T>) => { if (alive) setSaved({ load, attempt, state }); };
    publish({ status: 'loading' });
    const timer = setTimeout(() => { controller.abort(); publish({ status: 'error' }); }, 8000);
    void Promise.resolve().then(() => load(controller.signal)).then(value => {
      if (alive && !controller.signal.aborted) publish(readResult(value, validate));
    }).catch(() => { if (alive && !controller.signal.aborted) publish({ status: 'error' }); })
      .finally(() => clearTimeout(timer));
    return () => { alive = false; controller.abort(); clearTimeout(timer); };
  }, [load, validate, attempt]);
  return { state: saved?.load === load && saved.attempt === attempt ? saved.state : { status: 'loading' as const }, retry: () => setAttempt(n => n + 1) };
}
export default function AdminUsersPanel({ provider = unavailableUserDirectory, lang }: { provider?: UserDirectoryProvider; lang: string }) {
  const t = adminMessages(lang).users;
  const [id, setId] = useState(''), [verified, setVerified] = useState(''), [limit, setLimit] = useState(25);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors[cursors.length - 1];
  const request = useMemo(() => {
    try { return userQuery({ limit, ...(id === '' ? {} : { id: idFilter(id) }), ...(verified === '' ? {} : { emailVerified: verified === 'true' }), ...(cursor === undefined ? {} : { cursor }) }); }
    catch { return null; }
  }, [id, verified, limit, cursor]);
  const reset = () => setCursors([undefined]);
  return <div className="admin-users">
    <p>{t.readOnly}</p><p>{provider.source === 'mock' ? t.mockSource : provider.source === 'protected' ? t.providerSource : t.unavailableSource}</p>
    <div className="admin-user-filters">
      <label>{t.idFilter}<input inputMode="numeric" value={id} onChange={e => { setId(e.target.value); reset(); }} /></label>
      <label>{t.verificationFilter}<select value={verified} onChange={e => { setVerified(e.target.value); reset(); }}><option value="">{t.all}</option><option value="true">{t.verified}</option><option value="false">{t.unverified}</option></select></label>
      <label>{t.pageSize}<select value={limit} onChange={e => { setLimit(Number(e.target.value)); reset(); }}>{[25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
    </div>
    {!request ? <p role="alert">{t.invalidFilter}</p> : <DirectoryPage key={JSON.stringify(request)} provider={provider} query={request} lang={lang}
      previous={cursors.length > 1 ? () => setCursors(rows => rows.slice(0, -1)) : undefined}
      next={value => setCursors(rows => [...rows, value])} />}
  </div>;
}
function Feedback({ status, retry, lang }: { status: string; retry: () => void; lang: string }) {
  const t = adminMessages(lang), u = t.users;
  if (status === 'error') return <div role="alert">{t.error} <button type="button" onClick={retry}>{t.retry}</button></div>;
  return <p role="status">{status === 'loading' ? t.loading : status === 'denied' ? t.denied : status === 'unavailable' ? t.unavailable : u.empty}</p>;
}
function DirectoryPage({ provider, query, lang, previous, next }: { provider: UserDirectoryProvider; query: UserQuery; lang: string; previous?: () => void; next: (cursor: string) => void }) {
  const t = adminMessages(lang).users;
  const load = useCallback((signal: AbortSignal) => provider.list(query, signal), [provider, query]);
  const validate = useCallback((value: unknown) => userPage(value, query), [query]);
  const { state, retry } = useRead<UserPage>(load, validate);
  const [selected, setSelected] = useState<{ id: number; provider: UserDirectoryProvider } | null>(null);
  const detailButton = useRef<HTMLButtonElement | null>(null);
  const closeDetail = () => { setSelected(null); detailButton.current?.focus(); };
  return <>
    {state.status !== 'ready' ? <Feedback status={state.status} retry={retry} lang={lang} /> : <>
      <p role="status">{state.data.items.length ? t.loaded : t.empty}</p>
      {state.data.items.length > 0 && <div className="admin-user-table" role="region" aria-label={t.table} tabIndex={0}><table><caption>{t.table}</caption><thead><tr><th scope="col">{t.id}</th><th scope="col">{t.verification}</th><th scope="col">{t.account}</th><th scope="col">{t.detail}</th></tr></thead>
        <tbody>{state.data.items.map(row => <tr key={row.id}><td>{row.id}</td><td>{row.emailVerified ? t.verified : t.unverified}</td><td>{row.accountStatus === 'active' ? t.active : t.suspended}</td><td><button type="button" aria-label={`${t.detail} ${row.id}`} onClick={e => { detailButton.current = e.currentTarget; setSelected({ id: row.id, provider }); }}>{t.detail}</button></td></tr>)}</tbody></table></div>}
      <nav aria-label={t.pagination}><button type="button" disabled={!previous} onClick={previous}>{t.previous}</button><button type="button" disabled={state.data.nextCursor === null} onClick={() => { if (state.data.nextCursor) next(state.data.nextCursor); }}>{t.next}</button></nav>
    </>}
    {selected?.provider === provider && state.status === 'ready' && <UserDetail key={selected.id} provider={provider} id={selected.id} lang={lang} close={closeDetail} />}
  </>;
}
function UserDetail({ provider, id, lang, close }: { provider: UserDirectoryProvider; id: number; lang: string; close: () => void }) {
  const t = adminMessages(lang).users, heading = useRef<HTMLHeadingElement>(null);
  const load = useCallback((signal: AbortSignal) => provider.detail(id, signal), [provider, id]);
  const validate = useCallback((value: unknown) => directoryUser(value, id), [id]);
  const { state, retry } = useRead<DirectoryUser>(load, validate);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section aria-label={`${t.detail} ${id}`}><h3 ref={heading} tabIndex={-1}>{t.detail} {id}</h3>
    {state.status !== 'ready' ? <Feedback status={state.status} retry={retry} lang={lang} /> : <dl><dt>{t.id}</dt><dd>{state.data.id}</dd><dt>{t.verification}</dt><dd>{state.data.emailVerified ? t.verified : t.unverified}</dd><dt>{t.account}</dt><dd>{state.data.accountStatus === 'active' ? t.active : t.suspended}</dd></dl>}
    <button type="button" onClick={close}>{t.close}</button>
  </section>;
}
