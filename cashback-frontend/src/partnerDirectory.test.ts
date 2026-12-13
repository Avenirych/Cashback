import { commercialOperationsEnabled, demoPartnerProvider, resolveCatalogSeller, validatePartnerDirectory } from './partnerDirectory';
import { demoCatalogProvider } from './catalog';

const fixture = () => ({ partners: [{ id: 'fixture:partner:one', name: 'Synthetic', status: 'not-connected' }], sellers: [{ id: 'fixture:seller:one', partnerId: 'fixture:partner:one', name: 'Seller fixture', catalogSellerKey: 'A' }] });
test('demo directory references every catalog seller without duplicating offers or making requests', async () => {
  const fetchSpy = jest.spyOn(global, 'fetch');
  try {
    const signal = new AbortController().signal;
    const directory = await demoPartnerProvider.load(signal), catalog = await demoCatalogProvider.load(signal);
    expect(directory.partners).toHaveLength(5); expect(directory.sellers).toHaveLength(5);
    expect(directory.partners.every(partner => partner.status === 'demo')).toBe(true);
    expect(Object.isFrozen(directory)).toBe(true);
    for (const offer of catalog) {
      const resolved = resolveCatalogSeller(offer, directory)!;
      expect(resolved.seller.id).toBe(`demo:seller:${offer.seller}`);
      expect(resolved.partner.id).toBe(`demo:partner:${offer.seller}`);
      expect(commercialOperationsEnabled(resolved.partner)).toBe(false);
      expect(resolved.seller).not.toHaveProperty('offers');
    }
    expect(await demoPartnerProvider.load(signal)).toEqual(directory);
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally { fetchSpy.mockRestore(); }
});
test.each(['demo', 'not-connected', 'active'] as const)('%s is a directory status, never commercial authorization', status => {
  const input = fixture(); input.partners[0].status = status;
  const directory = validatePartnerDirectory(input);
  expect(directory.partners[0].status).toBe(status);
  expect(commercialOperationsEnabled(directory.partners[0])).toBe(false);
});
test('stable IDs survive renaming, sorting and serialization; unknown seller is unresolved', () => {
  const input = fixture(), first = validatePartnerDirectory(input);
  input.partners[0].name = 'Renamed'; input.sellers[0].name = 'Renamed seller';
  const renamed = validatePartnerDirectory(JSON.parse(JSON.stringify(input)));
  expect(renamed.partners[0].id).toBe(first.partners[0].id);
  expect(renamed.sellers[0].id).toBe(first.sellers[0].id);
  expect(resolveCatalogSeller({ seller: 'A' }, renamed)?.partner.name).toBe('Renamed');
  expect(resolveCatalogSeller({ seller: 'unknown' }, renamed)).toBeNull();
});
test.each([
  (input: any) => { input.partners[0].status = 'connected'; },
  (input: any) => { input.partners[0].status = { toString: () => 'active' }; },
  (input: any) => { input.partners.push({ ...input.partners[0] }); },
  (input: any) => { input.sellers.push({ ...input.sellers[0], id: 'another-id' }); },
  (input: any) => { input.sellers.push({ ...input.sellers[0], catalogSellerKey: 'B' }); },
  (input: any) => { input.sellers[0].partnerId = 'missing'; },
  (input: any) => { input.partners[0].id = ''; },
  (input: any) => { input.sellers[0].catalogSellerKey = ' '; },
  (input: any) => { input.sellers[0].name = ''; },
  (input: any) => { input.partners[0].id = 'https://unapproved.invalid'; },
])('ambiguous or malformed identity/status is rejected: %#', mutate => {
  const input = fixture(); mutate(input);
  expect(() => validatePartnerDirectory(input)).toThrow('PARTNER_DIRECTORY_INVALID');
});
test('ambiguous unchecked references are not guessed', () => {
  const directory = validatePartnerDirectory(fixture());
  expect(resolveCatalogSeller({ seller: 'A' }, { ...directory, sellers: [...directory.sellers, ...directory.sellers] })).toBeNull();
});
test('empty directory is valid; unmodeled fields are never retained', () => {
  expect(validatePartnerDirectory({ partners: [], sellers: [] })).toEqual({ partners: [], sellers: [] });
  const input = fixture(); Object.assign(input.partners[0], { checkoutUrl: 'https://unapproved.invalid', token: 'synthetic-private' });
  expect(validatePartnerDirectory(input).partners[0]).toEqual({ id: 'fixture:partner:one', name: 'Synthetic', status: 'not-connected' });
});
test('cancellation prevents demo loading', async () => {
  const controller = new AbortController(); controller.abort();
  await expect(demoPartnerProvider.load(controller.signal)).rejects.toThrow();
});
