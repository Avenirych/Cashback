import { CatalogProvider } from '../catalog';
import { commercialOperationsEnabled, demoPartnerProvider, Partner, PartnerDirectory, PartnerProvider, PartnerSeller, resolveCatalogSeller, validatePartnerDirectory } from '../partnerDirectory';
import { CatalogObservation, catalogObservation, readAdminCatalog } from './catalogDirectory';
import type { SyntheticView } from '../partnerIntegration/providerContracts';

/** A local, nonpersistent observation of the existing demo sources, not a commercial inventory receipt. */
export interface PartnerObservation {
  readonly source: 'demoPartnerProvider'; readonly observedAt: string;
  readonly directory: PartnerDirectory; readonly catalog: CatalogObservation | null;
}
export interface PartnerRow {
  readonly partner: Partner; readonly seller: PartnerSeller | null; readonly observedOffers: number | null;
}
export type PartnerRead = { readonly status: 'ready'; readonly data: PartnerObservation } | { readonly status: 'unavailable' };
function invalid(): never { throw new Error('ADMIN_PARTNERS_INVALID'); }
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return invalid();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(value).some(k => typeof k !== 'string' || !keys.includes(k) || !('value' in descriptors[k]))) return invalid();
  return value as Record<string, unknown>;
}
function records(value: unknown, keys: readonly string[]): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > 1000) return invalid();
  return Array.from({ length: value.length }, (_, i) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor || !('value' in descriptor)) return invalid();
    return object(descriptor.value, keys);
  });
}
export function partnerObservation(value: unknown): PartnerObservation {
  const data = object(value, ['source', 'observedAt', 'directory', 'catalog']);
  if (data.source !== 'demoPartnerProvider' || typeof data.observedAt !== 'string' || data.observedAt.length !== 24 ||
      !Number.isFinite(Date.parse(data.observedAt)) || new Date(data.observedAt).toISOString() !== data.observedAt) return invalid();
  const raw = object(data.directory, ['partners', 'sellers']);
  // Reject unsafe/unmodeled fields before reusing the canonical identity and relationship validator.
  const directory = validatePartnerDirectory({
    partners: records(raw.partners, ['id', 'name', 'status']),
    sellers: records(raw.sellers, ['id', 'partnerId', 'name', 'catalogSellerKey']),
  });
  if (directory.partners.some(partner => partner.status !== 'demo' || commercialOperationsEnabled(partner))) return invalid();
  const catalog = data.catalog === null ? null : catalogObservation(data.catalog);
  return Object.freeze({ source: 'demoPartnerProvider', observedAt: data.observedAt, directory, catalog });
}
export function partnerRows(observation: PartnerObservation): { readonly rows: readonly PartnerRow[]; readonly unresolvedOffers: number | null } {
  const counts = new Map<string, number>(); let unresolved = 0;
  for (const offer of observation.catalog?.items ?? []) {
    const match = resolveCatalogSeller(offer, observation.directory);
    if (match) counts.set(match.seller.id, (counts.get(match.seller.id) ?? 0) + 1); else unresolved++;
  }
  const rows = observation.directory.partners.flatMap(partner => {
    const sellers = observation.directory.sellers.filter(seller => seller.partnerId === partner.id);
    return (sellers.length ? sellers : [null]).map(seller => Object.freeze({ partner, seller,
      observedOffers: observation.catalog === null || seller === null ? null : counts.get(seller.id) ?? 0 }));
  });
  return Object.freeze({ rows: Object.freeze(rows), unresolvedOffers: observation.catalog === null ? null : unresolved });
}
export async function readAdminPartners(provider: PartnerProvider, catalogProvider: CatalogProvider, signal: AbortSignal): Promise<PartnerRead> {
  if (provider !== demoPartnerProvider) return { status: 'unavailable' };
  const directory = await provider.load(signal), observedAt = new Date().toISOString();
  if (signal.aborted) throw new Error('ADMIN_PARTNERS_CANCELLED');
  let catalog: CatalogObservation | null = null;
  try { const read = await readAdminCatalog(catalogProvider, signal); if (read.status === 'ready') catalog = read.data; }
  catch { if (signal.aborted) throw new Error('ADMIN_PARTNERS_CANCELLED'); }
  if (signal.aborted) throw new Error('ADMIN_PARTNERS_CANCELLED');
  return { status: 'ready', data: partnerObservation({ source: 'demoPartnerProvider', observedAt, directory, catalog }) };
}
/** Filter only the source-bound projection; unknown attribution stays outside source rows. */
export function syntheticPartnerRows(view: SyntheticView, search: string, sourceId: string) {
  return view.admin.sources.filter(row => (!sourceId || row.sourceId === sourceId) &&
    [row.sourceId, row.source.namespace, row.source.partnerId].some(value => value.toLowerCase().includes(search.trim().toLowerCase())));
}
