import { useEffect, useMemo, useState } from 'react';
import { CatalogProvider, CATEGORY_OPTIONS, computeOffer, demoCatalogProvider, filterCatalog, SortMode, sortCatalog } from '../../catalog';
import { catalogCategory, catalogTitle, getCatalogMessages } from '../../catalogMessages';
import { adminMessages } from '../../admin/adminMessages';
import { CatalogRead, readAdminCatalog } from '../../admin/catalogDirectory';

export default function AdminCatalogPanel({ provider = demoCatalogProvider, lang }: { provider?: CatalogProvider; lang: string }) {
  return <CatalogLoad provider={provider} lang={lang} />;
}
function CatalogLoad({ provider, lang }: { provider: CatalogProvider; lang: string }) {
  const t = adminMessages(lang), a = t.catalog;
  const [attempt, setAttempt] = useState(0), [saved, setSaved] = useState<{ provider: CatalogProvider; attempt: number; read: CatalogRead | { status: 'loading' } | { status: 'error' } } | null>(null);
  useEffect(() => {
    const controller = new AbortController(); let alive = true;
    const publish = (read: CatalogRead | { status: 'loading' } | { status: 'error' }) => { if (alive) setSaved({ provider, attempt, read }); };
    publish({ status: 'loading' });
    const timer = setTimeout(() => { controller.abort(); publish({ status: 'error' }); }, 8000);
    void readAdminCatalog(provider, controller.signal).then(read => { if (alive && !controller.signal.aborted) publish(read); })
      .catch(() => { if (alive && !controller.signal.aborted) publish({ status: 'error' }); }).finally(() => clearTimeout(timer));
    return () => { alive = false; controller.abort(); clearTimeout(timer); };
  }, [provider, attempt]);
  const read = saved?.provider === provider && saved.attempt === attempt ? saved.read : { status: 'loading' as const };
  return <div className="admin-catalog"><p>{a.demo}</p>
    {read.status === 'loading' ? <p role="status">{t.loading}</p> : read.status === 'unavailable' ? <p role="status">{t.unavailable}</p> : read.status === 'error' ?
      <div role="alert">{t.error} <button type="button" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button></div> :
      <CatalogRows key={read.data.observedAt} observation={read.data} lang={lang} />}
  </div>;
}
function CatalogRows({ observation, lang }: { observation: Extract<CatalogRead, { status: 'ready' }>['data']; lang: string }) {
  const t = adminMessages(lang), a = t.catalog, c = getCatalogMessages(lang);
  const [search, setSearch] = useState(''), [category, setCategory] = useState(''), [seller, setSeller] = useState(''), [sort, setSort] = useState<SortMode>('bestPrice'), [page, setPage] = useState(0);
  const sellers = useMemo(() => [...new Set(observation.items.map(item => item.seller))].sort(), [observation.items]);
  const rows = useMemo(() => sortCatalog(filterCatalog(observation.items, category || null, search,
    item => `${catalogTitle(item, lang)} ${catalogCategory(item.category, lang)} ${item.seller}`).filter(item => !seller || item.seller === seller).map(item => computeOffer(item)), sort),
  [observation.items, category, search, seller, sort, lang]);
  const totalPages = Math.max(1, Math.ceil(rows.length / 25)), currentPage = Math.min(page, totalPages - 1), visible = rows.slice(currentPage * 25, currentPage * 25 + 25);
  const reset = () => setPage(0), number = (value: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(value);
  const money = (value: number) => new Intl.NumberFormat(lang, { style: 'currency', currency: observation.currency }).format(value);
  return <><dl><dt>{t.source}</dt><dd>{a.source}</dd><dt>{a.observed}</dt><dd><time dateTime={observation.observedAt}>{new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'medium', timeZone: 'UTC' }).format(new Date(observation.observedAt))} UTC</time></dd></dl>
    <div className="admin-user-filters">
      <label>{c.search}<input value={search} onChange={e => { setSearch(e.target.value); reset(); }} /></label>
      <label>{c.categories}<select value={category} onChange={e => { setCategory(e.target.value); reset(); }}><option value="">{c.allCategories}</option>{CATEGORY_OPTIONS.map(value => <option key={value} value={value}>{catalogCategory(value, lang)}</option>)}</select></label>
      <label>{c.seller}<select value={seller} onChange={e => { setSeller(e.target.value); reset(); }}><option value="">{a.allSellers}</option>{sellers.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label>{c.sortLabel}<select value={sort} onChange={e => { setSort(e.target.value as SortMode); reset(); }}>{(['bestPrice', 'bestDiscount', 'bestCashback', 'bestDeal'] as const).map((value, i) => <option key={value} value={value}>{[c.sortBestPrice, c.sortBestDiscount, c.sortBestCashback, c.sortBestDeal][i]}</option>)}</select></label>
    </div><p role="status">{observation.items.length === 0 ? t.empty : rows.length === 0 ? c.noResults : `${a.matches}: ${rows.length}`}</p>
    {visible.length > 0 && <div className="admin-user-table" role="region" aria-label={a.table} tabIndex={0}><table><caption>{a.table}</caption><thead><tr>{[a.id, c.product, a.category, c.seller, c.basePrice, c.discount, c.discounted, c.cashback].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{visible.map(row => <tr key={row.id}><td>{row.id}</td><td>{catalogTitle(row, lang)}</td><td>{catalogCategory(row.category, lang)}</td><td>{row.seller}</td><td>{money(row.basePrice)}</td><td>{number(row.discountPercent)}%</td><td>{money(row.discounted)}</td><td>{number(row.cashbackPercent)}%</td></tr>)}</tbody></table></div>}
    <nav aria-label={a.pagination}><button type="button" disabled={currentPage === 0} onClick={() => setPage(n => n - 1)}>{a.previous}</button><span>{a.page}: {currentPage + 1} / {totalPages}</span><button type="button" disabled={currentPage + 1 >= totalPages} onClick={() => setPage(n => n + 1)}>{a.next}</button></nav>
  </>;
}
