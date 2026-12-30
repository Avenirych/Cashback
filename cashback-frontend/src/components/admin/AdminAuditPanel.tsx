import { useCallback, useEffect, useMemo, useState } from 'react';
import { adminMessages } from '../../admin/adminMessages';
import { AuditDirectoryProvider, AuditPage, AuditQuery, auditActions, auditPage, auditQuery, auditReasons, auditResults, auditTargets, unavailableAuditDirectory } from '../../admin/auditDirectory';
import { idFilter, ReadResult, readResult } from '../../admin/userDirectory';

export default function AdminAuditPanel({ provider = unavailableAuditDirectory, lang }: { provider?: AuditDirectoryProvider; lang: string }) {
  const t = adminMessages(lang).audit;
  const [actor, setActor] = useState(''), [targetId, setTargetId] = useState(''), [action, setAction] = useState(''), [target, setTarget] = useState(''), [result, setResult] = useState('');
  const [limit, setLimit] = useState(25), [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors[cursors.length - 1];
  const query = useMemo(() => {
    try { return auditQuery({ limit, ...(cursor === undefined ? {} : { cursor }), ...(actor === '' ? {} : { actorId: idFilter(actor) }), ...(targetId === '' ? {} : { targetId: idFilter(targetId) }),
      ...(action === '' ? {} : { action }), ...(target === '' ? {} : { target }), ...(result === '' ? {} : { result }) }); } catch { return null; }
  }, [limit, cursor, actor, targetId, action, target, result]);
  const reset = () => setCursors([undefined]);
  return <div className="admin-audit"><p>{t.readOnly}</p><p>{provider.source === 'mock' ? t.mockSource : provider.source === 'protected' ? t.providerSource : t.unavailableSource}</p>
    <div className="admin-user-filters">
      <label>{t.actorFilter}<input inputMode="numeric" value={actor} onChange={e => { setActor(e.target.value); reset(); }} /></label>
      <label>{t.targetIdFilter}<input inputMode="numeric" value={targetId} onChange={e => { setTargetId(e.target.value); reset(); }} /></label>
      <label>{t.action}<select value={action} onChange={e => { setAction(e.target.value); reset(); }}><option value="">{t.all}</option>{auditActions.map((value, i) => <option key={value} value={value}>{t.actions[i]}</option>)}</select></label>
      <label>{t.target}<select value={target} onChange={e => { setTarget(e.target.value); reset(); }}><option value="">{t.all}</option>{auditTargets.map((value, i) => <option key={value} value={value}>{t.targets[i]}</option>)}</select></label>
      <label>{t.result}<select value={result} onChange={e => { setResult(e.target.value); reset(); }}><option value="">{t.all}</option>{auditResults.map((value, i) => <option key={value} value={value}>{t.results[i]}</option>)}</select></label>
      <label>{t.pageSize}<select value={limit} onChange={e => { setLimit(Number(e.target.value)); reset(); }}>{[25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
    </div>
    {!query ? <p role="alert">{t.invalidFilter}</p> : <AuditRead key={JSON.stringify(query)} query={query} provider={provider} lang={lang}
      previous={cursors.length > 1 ? () => setCursors(rows => rows.slice(0, -1)) : undefined} next={value => setCursors(rows => [...rows, value])} />}
  </div>;
}
type AuditState = ReadResult<AuditPage> | { status: 'loading' | 'error' };
function AuditRead({ query, provider, lang, previous, next }: { query: AuditQuery; provider: AuditDirectoryProvider; lang: string; previous?: () => void; next: (cursor: string) => void }) {
  const t = adminMessages(lang), a = t.audit;
  const [attempt, setAttempt] = useState(0), [saved, setSaved] = useState<{ provider: AuditDirectoryProvider; attempt: number; state: AuditState } | null>(null);
  useEffect(() => {
    const controller = new AbortController(); let alive = true;
    const publish = (state: AuditState) => { if (alive) setSaved({ provider, attempt, state }); };
    publish({ status: 'loading' });
    const timer = setTimeout(() => { controller.abort(); publish({ status: 'error' }); }, 8000);
    void Promise.resolve().then(() => provider.list(query, controller.signal)).then(value => { if (alive && !controller.signal.aborted) publish(readResult(value, data => auditPage(data, query))); })
      .catch(() => { if (alive && !controller.signal.aborted) publish({ status: 'error' }); }).finally(() => clearTimeout(timer));
    return () => { alive = false; controller.abort(); clearTimeout(timer); };
  }, [provider, query, attempt]);
  const state = saved?.provider === provider && saved.attempt === attempt ? saved.state : { status: 'loading' as const };
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  if (state.status === 'error') return <div role="alert">{t.error} <button type="button" onClick={retry}>{t.retry}</button></div>;
  if (state.status !== 'ready') return <p role="status">{state.status === 'loading' ? t.loading : state.status === 'denied' ? t.denied : t.unavailable}</p>;
  const date = (value: string) => new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
  return <><p role="status">{state.data.items.length ? a.loaded : a.empty}</p>
    {state.data.items.length > 0 && <div className="admin-user-table" role="region" aria-label={a.table} tabIndex={0}><table><caption>{a.table}</caption><thead><tr>{[a.id, a.actor, a.action, a.target, a.targetId, a.reason, a.result, a.time, a.requestId].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
      {state.data.items.map(row => <tr key={row.id}><td>{row.id}</td><td>{row.actorId}</td><td>{a.actions[auditActions.indexOf(row.action)]}</td><td>{a.targets[auditTargets.indexOf(row.target)]}</td><td>{row.targetId}</td><td>{a.reasons[auditReasons.indexOf(row.reason)]}</td><td>{a.results[auditResults.indexOf(row.result)]}</td><td><time dateTime={row.time}>{date(row.time)} UTC</time></td><td>{row.requestId}</td></tr>)}
    </tbody></table></div>}
    <nav aria-label={a.pagination}><button type="button" disabled={!previous} onClick={previous}>{a.previous}</button><button type="button" disabled={state.data.nextCursor === null} onClick={() => { if (state.data.nextCursor) next(state.data.nextCursor); }}>{a.next}</button></nav>
  </>;
}
