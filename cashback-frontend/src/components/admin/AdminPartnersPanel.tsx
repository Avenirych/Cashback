import { useEffect, useMemo, useState } from 'react';
import { CatalogProvider, demoCatalogProvider } from '../../catalog';
import { demoPartnerProvider, PartnerProvider } from '../../partnerDirectory';
import { getPartnerMessages } from '../../partnerMessages';
import { adminMessages } from '../../admin/adminMessages';
import { PartnerObservation, PartnerRead, partnerRows, readAdminPartners } from '../../admin/partnerDirectory';

export default function AdminPartnersPanel({ provider = demoPartnerProvider, catalogProvider = demoCatalogProvider, lang }: { provider?: PartnerProvider; catalogProvider?: CatalogProvider; lang: string }) {
  const t = adminMessages(lang), a = t.partners, p = getPartnerMessages(lang);
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState<{ provider: PartnerProvider; catalogProvider: CatalogProvider; attempt: number; read: PartnerRead | { status: 'error' } } | null>(null);
  useEffect(() => {
    const controller = new AbortController(); let alive = true;
    const publish = (read: PartnerRead | { status: 'error' }) => { if (alive) setSaved({ provider, catalogProvider, attempt, read }); };
    setSaved(null);
    const timer = setTimeout(() => { controller.abort(); publish({ status: 'error' }); }, 8000);
    void readAdminPartners(provider, catalogProvider, controller.signal).then(read => { if (alive && !controller.signal.aborted) publish(read); })
      .catch(() => { if (alive && !controller.signal.aborted) publish({ status: 'error' }); }).finally(() => clearTimeout(timer));
    return () => { alive = false; controller.abort(); clearTimeout(timer); };
  }, [provider, catalogProvider, attempt]);
  const read = saved?.provider === provider && saved.catalogProvider === catalogProvider && saved.attempt === attempt ? saved.read : { status: 'loading' as const };
  return <div className="admin-partners"><p>{p.notice}</p><p>{a.readOnly}</p>
    {read.status === 'loading' ? <p role="status">{p.loading}</p> : read.status === 'unavailable' ? <p role="status">{t.unavailable}</p> : read.status === 'error' ?
      <div role="alert">{p.error} <button type="button" onClick={() => setAttempt(n => n + 1)}>{p.retry}</button></div> : <PartnerRows key={read.data.observedAt} observation={read.data} lang={lang} />}
  </div>;
}
function PartnerRows({ observation, lang }: { observation: PartnerObservation; lang: string }) {
  const t = adminMessages(lang), a = t.partners, p = getPartnerMessages(lang);
  const [search, setSearch] = useState(''), [partnerId, setPartnerId] = useState(''), [page, setPage] = useState(0);
  const projection = useMemo(() => partnerRows(observation), [observation]);
  const rows = useMemo(() => projection.rows.filter(row => (!partnerId || row.partner.id === partnerId) &&
    [row.partner.id, row.partner.name, row.seller?.id, row.seller?.name, row.seller?.catalogSellerKey].some(value => value?.toLowerCase().includes(search.trim().toLowerCase()))), [projection.rows, partnerId, search]);
  const pages = Math.max(1, Math.ceil(rows.length / 25)), current = Math.min(page, pages - 1);
  const number = (value: number) => new Intl.NumberFormat(lang).format(value);
  const time = (value: string) => <time dateTime={value}>{new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))} UTC</time>;
  return <><dl><dt>{t.source}</dt><dd>{a.source}</dd><dt>{a.observed}</dt><dd>{time(observation.observedAt)}</dd></dl>
    <p>{a.scope}</p>{observation.catalog === null ? <p role="status">{a.catalogUnavailable}</p> :
      <dl><dt>{a.catalogSource}</dt><dd>{t.catalog.source}</dd><dt>{t.catalog.observed}</dt><dd>{time(observation.catalog.observedAt)}</dd><dt>{a.observedOffers}</dt><dd>{number(observation.catalog.items.length)}</dd><dt>{a.unresolved}</dt><dd>{number(projection.unresolvedOffers!)}</dd></dl>}
    <div className="admin-user-filters"><label>{a.search}<input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} /></label>
      <label>{a.partnerFilter}<select value={partnerId} onChange={e => { setPartnerId(e.target.value); setPage(0); }}><option value="">{a.allPartners}</option>{observation.directory.partners.map(partner => <option key={partner.id} value={partner.id}>{partner.name} ({partner.id})</option>)}</select></label></div>
    <p role="status">{observation.directory.partners.length === 0 ? p.empty : rows.length === 0 ? a.noResults : `${a.matches}: ${number(rows.length)}`}</p>
    {rows.length > 0 && <div className="admin-user-table" role="region" aria-label={a.table} tabIndex={0}><table><caption>{a.table}</caption><thead><tr>{[a.partnerId, p.partner, a.status, a.sellerId, p.seller, a.catalogKey, a.offerCount].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.slice(current * 25, current * 25 + 25).map(row => <tr key={JSON.stringify([row.partner.id, row.seller?.id])}><td>{row.partner.id}</td><td>{row.partner.name}</td><td>{p.demo}</td><td>{row.seller?.id ?? a.noSellers}</td><td>{row.seller?.name ?? a.notApplicable}</td><td>{row.seller?.catalogSellerKey ?? a.notApplicable}</td><td>{row.observedOffers === null ? (row.seller ? a.unavailableCount : a.notApplicable) : number(row.observedOffers)}</td></tr>)}</tbody></table></div>}
    <nav aria-label={a.pagination}><button type="button" disabled={current === 0} onClick={() => setPage(n => n - 1)}>{t.catalog.previous}</button><span>{t.catalog.page}: {current + 1} / {pages}</span><button type="button" disabled={current + 1 >= pages} onClick={() => setPage(n => n + 1)}>{t.catalog.next}</button></nav>
  </>;
}
