import { CatalogOffer, CATEGORY_OPTIONS, computeOffer, demoCatalogProvider, filterCatalog, sortCatalog } from './catalog';
import { catalogCategory, catalogTitle, getCatalogMessages } from './catalogMessages';

const offer: CatalogOffer = { id: 1, title: 'Sample Product #1', category: 'Books', seller: 'A', basePrice: 125, discountPercent: 12, cashbackPercent: 7.5, qualityScore: 80, popularityScore: 80, deliveryScore: 80, image: '/assets/product-sample.png' };

test('the shared demo provider is deterministic, immutable, complete and makes no network requests', async () => {
  const fetchSpy = jest.spyOn(global, 'fetch');
  try {
    const first = await demoCatalogProvider.load(new AbortController().signal);
    const second = await demoCatalogProvider.load(new AbortController().signal);
    expect(first).toBe(second); expect(first).toHaveLength(100);
    expect(new Set(first.map(item => item.id)).size).toBe(100);
    expect(new Set(first.map(item => item.seller))).toEqual(new Set(['A', 'B', 'C', 'D', 'E']));
    expect(Object.isFrozen(first)).toBe(true);
    for (const item of first) {
      expect(Object.isFrozen(item)).toBe(true);
      expect(CATEGORY_OPTIONS).toContain(item.category);
      expect(item.basePrice).toBeGreaterThanOrEqual(100); expect(item.basePrice).toBeLessThanOrEqual(200);
      expect(item.discountPercent).toBeGreaterThanOrEqual(3); expect(item.discountPercent).toBeLessThanOrEqual(20);
      expect(item.cashbackPercent).toBeGreaterThanOrEqual(5); expect(item.cashbackPercent).toBeLessThanOrEqual(15);
      expect(item.image).toBe('/assets/product-sample.png');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally { fetchSpy.mockRestore(); }
});
test('an aborted demo load is rejected', async () => {
  const controller = new AbortController(); controller.abort();
  await expect(demoCatalogProvider.load(controller.signal)).rejects.toThrow('CATALOG_CANCELLED');
});
test('discount, cashback and bonus simulation use the same rounded GBP amounts', () => {
  expect(computeOffer(offer)).toMatchObject({ discounted: 110, cashbackAmount: 8.25, appliedBonus: 0, effectivePrice: 101.75 });
  expect(computeOffer(offer, 10)).toMatchObject({ appliedBonus: 10, effectivePrice: 91.75 });
  expect(computeOffer(offer, -10).appliedBonus).toBe(0);
  expect(computeOffer(offer, 10000)).toMatchObject({ appliedBonus: 101, effectivePrice: 0.75 });
  expect(computeOffer({ ...offer, basePrice: 1000 }, 10000).appliedBonus).toBe(240);
  expect(offer.basePrice).toBe(125);
});
test('category and normalized search compose without changing input', () => {
  const items = [offer, { ...offer, id: 2, title: 'Other', seller: 'B', category: 'Health & Beauty' }];
  expect(filterCatalog(items, 'Books', ' sample ')).toEqual([offer]);
  expect(filterCatalog(items, 'Books', 'Other')).toEqual([]);
  expect(filterCatalog(items, null, 'HEALTH')).toEqual([items[1]]);
  expect(filterCatalog(items, null, 'B')).toHaveLength(2);
  expect(filterCatalog(items, null, 'not present')).toEqual([]);
  expect(items).toHaveLength(2);
});
test.each([
  ['bestPrice', [2, 1, 3]], ['bestDiscount', [3, 1, 2]],
  ['bestCashback', [3, 1, 2]], ['bestDeal', [2, 1, 3]],
] as const)('%s sorts shared calculations without mutating source', (mode, expected) => {
  const items = [
    { ...offer, basePrice: 100, discountPercent: 10, cashbackPercent: 10 },
    { ...offer, id: 2, basePrice: 80, discountPercent: 5, cashbackPercent: 5 },
    { ...offer, id: 3, basePrice: 200, discountPercent: 20, cashbackPercent: 15 },
  ].map(item => computeOffer(item));
  expect(sortCatalog(items, mode).map(item => item.id)).toEqual(expected);
  expect(items.map(item => item.id)).toEqual([1, 2, 3]);
});
test.each(['en', 'ru', 'de', 'fr'])('%s localizes the entire demo model without changing identities', lang => {
  expect(Object.values(getCatalogMessages(lang)).every(value => value.length > 0)).toBe(true);
  for (const category of CATEGORY_OPTIONS) expect(catalogCategory(category, lang)).toBeTruthy();
  expect(catalogTitle(offer, lang)).toContain('#1');
  expect(catalogTitle({ ...offer, title: 'Future partner title' }, lang)).toBe('Future partner title');
  expect(catalogCategory('Future category', lang)).toBe('Future category');
});
