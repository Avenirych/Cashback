import { partnerObservation, partnerRows, readAdminPartners } from './partnerDirectory';
import { demoPartnerProvider, commercialOperationsEnabled, PartnerDirectory } from '../partnerDirectory';
import { demoCatalogProvider } from '../catalog';
import { syntheticPartnerRows } from './partnerDirectory';
import { syntheticAdminFixture } from './catalogDirectory';
// Synthetic boundary fixtures are test-only; runtime data always comes from the shared demo provider.
const directory = () => ({ partners: [{ id: 'partner:one', name: 'Test partner', status: 'demo' }], sellers: [{ id: 'seller:one', partnerId: 'partner:one', name: 'Test seller', catalogSellerKey: 'A' }] });
const observation = () => ({ source: 'demoPartnerProvider', observedAt: '2026-12-28T12:00:00.000Z', directory: directory(), catalog: null });
afterEach(() => jest.restoreAllMocks());
test('existing provider and exact resolver identities cover the observed demo catalog', async () => {
  const signal = new AbortController().signal, original = await demoPartnerProvider.load(signal);
  const read = await readAdminPartners(demoPartnerProvider, demoCatalogProvider, signal);
  expect(read.status).toBe('ready'); if (read.status !== 'ready') throw Error('read unavailable');
  expect(read.data.directory).toEqual(original); const projected = partnerRows(read.data);
  expect(projected.rows).toHaveLength(original.sellers.length); expect(projected.unresolvedOffers).toBe(0);
  expect(projected.rows.reduce((sum, row) => sum + row.observedOffers!, 0)).toBe(100);
  for (const row of projected.rows) {
    expect(row.seller?.partnerId).toBe(row.partner.id); expect(row.observedOffers).toBe(read.data.catalog!.items.filter(item => item.seller === row.seller!.catalogSellerKey).length);
    expect(commercialOperationsEnabled(row.partner)).toBe(false);
  }
  expect(Object.isFrozen(read.data.directory.sellers[0])).toBe(true);
});
test.each(['source', 'observedAt', 'directory', 'catalog'])('missing %s rejects', key => {
  const data: Record<string, unknown> = observation(); delete data[key]; expect(() => partnerObservation(data)).toThrow();
});
test.each([{ source: 'live' }, { observedAt: 'today' }, { observedAt: '2026-12-28' }, { catalog: {} }, { private: 'SECRET' }])('contradictory metadata rejects %j', patch => { expect(() => partnerObservation({ ...observation(), ...patch })).toThrow(); });
test.each([
  (data: ReturnType<typeof directory>) => { data.partners[0].id = ''; },
  (data: ReturnType<typeof directory>) => { data.partners[0].name = ''; },
  (data: ReturnType<typeof directory>) => { data.partners[0].status = 'active'; },
  (data: ReturnType<typeof directory>) => { data.partners[0].status = 'not-connected'; },
  (data: ReturnType<typeof directory>) => { data.partners.push({ ...data.partners[0] }); },
  (data: ReturnType<typeof directory>) => { data.sellers.push({ ...data.sellers[0], id: 'different' }); },
  (data: ReturnType<typeof directory>) => { data.sellers.push({ ...data.sellers[0], catalogSellerKey: 'B' }); },
  (data: ReturnType<typeof directory>) => { data.sellers[0].partnerId = 'missing'; },
  (data: ReturnType<typeof directory>) => { data.sellers[0].catalogSellerKey = ' '; },
  (data: ReturnType<typeof directory>) => { Object.assign(data.partners[0], { token: 'SECRET' }); },
  (data: ReturnType<typeof directory>) => { Object.assign(data.sellers[0], { url: 'https://unapproved.invalid' }); },
])('invalid or ambiguous directory rejects %#', mutate => { const data = directory(); mutate(data); expect(() => partnerObservation({ ...observation(), directory: data })).toThrow(); });
test('sparse, oversized and accessor collections reject without evaluating getters', () => {
  expect(() => partnerObservation({ ...observation(), directory: { partners: Array(1), sellers: [] } })).toThrow();
  expect(() => partnerObservation({ ...observation(), directory: { partners: Array(1001), sellers: [] } })).toThrow();
  const data = directory(), getter = jest.fn(); Object.defineProperty(data.sellers[0], 'name', { get: getter });
  expect(() => partnerObservation({ ...observation(), directory: data })).toThrow(); expect(getter).not.toHaveBeenCalled();
});
test('zero counts, unavailable observation, no sellers and unresolved offers are distinct', async () => {
  const items = await demoCatalogProvider.load(new AbortController().signal);
  const catalog = { source: 'demoCatalogProvider', currency: 'EUR', observedAt: observation().observedAt, items: [] };
  const zero = partnerRows(partnerObservation({ ...observation(), catalog })); expect(zero.rows[0].observedOffers).toBe(0); expect(zero.unresolvedOffers).toBe(0);
  expect(partnerRows(partnerObservation(observation())).rows[0].observedOffers).toBeNull();
  const unmatched = partnerRows(partnerObservation({ ...observation(), catalog: { ...catalog, items: [{ ...items[0], seller: 'unmapped' }] } }));
  expect(unmatched.rows[0].observedOffers).toBe(0); expect(unmatched.unresolvedOffers).toBe(1);
  expect(partnerRows(partnerObservation({ ...observation(), directory: { partners: directory().partners, sellers: [] }, catalog })).rows[0].seller).toBeNull();
  expect(partnerRows(partnerObservation({ ...observation(), directory: { partners: [], sellers: [] }, catalog })).rows).toEqual([]);
});
test('unknown sources are never called or relabelled; unavailable catalog preserves directory', async () => {
  const unknown = { load: jest.fn() }, signal = new AbortController().signal;
  expect(await readAdminPartners(unknown, demoCatalogProvider, signal)).toEqual({ status: 'unavailable' }); expect(unknown.load).not.toHaveBeenCalled();
  jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue(directory() as PartnerDirectory);
  const read = await readAdminPartners(demoPartnerProvider, unknown, signal); expect(read).toEqual({ status: 'ready', data: expect.objectContaining({ catalog: null }) }); expect(unknown.load).not.toHaveBeenCalled();
});
test('catalog failure cannot masquerade as zero and cancellation rejects late results', async () => {
  jest.spyOn(demoPartnerProvider, 'load').mockResolvedValue(directory() as PartnerDirectory); jest.spyOn(demoCatalogProvider, 'load').mockRejectedValue(Error('SECRET'));
  expect(await readAdminPartners(demoPartnerProvider, demoCatalogProvider, new AbortController().signal)).toEqual({ status: 'ready', data: expect.objectContaining({ catalog: null }) });
  const controller = new AbortController(); controller.abort(); await expect(readAdminPartners(demoPartnerProvider, demoCatalogProvider, controller.signal)).rejects.toThrow('ADMIN_PARTNERS_CANCELLED');
});
test('synthetic directory filters exact source identities without legacy coercion',()=>{
 const view=syntheticAdminFixture(Date.UTC(2027,0,1)).provider.read(Date.UTC(2027,0,1)),row=view.admin.sources[0];
 expect(syntheticPartnerRows(view,'alpha',row.sourceId)).toEqual([row]);expect(syntheticPartnerRows(view,'','another')).toEqual([]);
 expect(row.lastAcceptedRevision).toBe(1);expect(row.latestAttemptedRevision).toBe(1);expect(row.lastSuccessfulImportAt).toBeNull();
 expect(row.lastImportOutcome?.sourceId).toBe(row.sourceId);expect(view.admin.unknownAttribution).toBeNull();
});
