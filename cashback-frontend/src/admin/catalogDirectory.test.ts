import { catalogObservation, readAdminCatalog } from './catalogDirectory';
import { CATEGORY_OPTIONS, demoCatalogProvider, PRODUCT_IMAGE } from '../catalog';
const item = { id: 1, title: 'Test', seller: 'Seller', category: CATEGORY_OPTIONS[0], image: PRODUCT_IMAGE, basePrice: 0, discountPercent: 0, cashbackPercent: 0, qualityScore: 0, popularityScore: 0, deliveryScore: 0 };
const observation = () => ({ source: 'demoCatalogProvider', currency: 'EUR', observedAt: '2026-12-28T12:00:00.000Z', items: [item] });
afterEach(() => jest.restoreAllMocks());
test('shared source identities, immutable projection and valid zero values', async () => {
  const signal = new AbortController().signal, source = await demoCatalogProvider.load(signal), read = await readAdminCatalog(demoCatalogProvider, signal);
  expect(read.status).toBe('ready');
  expect(read).toEqual({ status: 'ready', data: expect.objectContaining({ items: source, source: 'demoCatalogProvider', currency: 'EUR' }) });
  const data = catalogObservation(observation()); expect(data.items[0].basePrice).toBe(0); expect(Object.isFrozen(data.items[0])).toBe(true);
});
test.each(['source', 'currency', 'observedAt', 'items'])('missing %s rejects', key => { const data: Record<string, unknown> = observation(); delete data[key]; expect(() => catalogObservation(data)).toThrow('ADMIN_CATALOG_INVALID'); });
test.each([{ source: 'live' }, { currency: 'USD' }, { observedAt: 'today' }, { items: [item, item] }, { items: Array(1) }, { secret: 'private' }])('contradictory metadata or collection rejects %j', patch => { expect(() => catalogObservation({ ...observation(), ...patch })).toThrow(); });
test.each([{ id: 0 }, { title: '' }, { seller: '' }, { category: 'unknown' }, { image: 'https://example.com/a' }, { basePrice: -1 }, { basePrice: Infinity }, { discountPercent: 101 }, { cashbackPercent: NaN }, { qualityScore: -1 }, { deliveryScore: '0' }, { secret: 'private' }])('malformed item rejects %j', patch => { expect(() => catalogObservation({ ...observation(), items: [{ ...item, ...patch }] })).toThrow(); });
test('accessors are rejected without evaluation', () => { const getter = jest.fn(); const data = Object.defineProperty(observation(), 'currency', { get: getter }); expect(() => catalogObservation(data)).toThrow(); expect(getter).not.toHaveBeenCalled(); });
test('unknown provider unavailable without invocation; cancelled result rejected', async () => {
  const unknown = { load: jest.fn() }; expect(await readAdminCatalog(unknown, new AbortController().signal)).toEqual({ status: 'unavailable' }); expect(unknown.load).not.toHaveBeenCalled();
  jest.spyOn(demoCatalogProvider, 'load').mockResolvedValue([item]); const controller = new AbortController(); controller.abort(); await expect(readAdminCatalog(demoCatalogProvider, controller.signal)).rejects.toThrow('ADMIN_CATALOG_CANCELLED');
});
