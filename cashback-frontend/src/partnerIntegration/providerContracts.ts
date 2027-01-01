import type { CatalogOffer, CatalogProvider } from '../catalog';
import type { PartnerDirectory, PartnerProvider } from '../partnerDirectory';
import type { CatalogRead } from '../admin/catalogDirectory';
import type { PartnerRead } from '../admin/partnerDirectory';
import { projectCatalog } from './catalogProjection';
import { projectBoundAdmin } from './adminProjection';
import { assertImportScope, ImportScope } from './importReceipt';

/** Legacy types stay intact; no lossy conversion from tuple IDs, minor units or basis points. */
export interface LegacyDemoBoundary {
  readonly kind: 'legacy-demo'; readonly catalog: CatalogProvider; readonly partners: PartnerProvider;
  readonly offerShape?: CatalogOffer; readonly directoryShape?: PartnerDirectory;
  readonly catalogReadShape?: CatalogRead; readonly partnerReadShape?: PartnerRead;
}
export interface SyntheticSourceClassification { readonly kind: 'synthetic-snapshot'; readonly scopeId: string; readonly live: false }
export type SyntheticView = Readonly<{
  source: SyntheticSourceClassification;
  status: 'loading' | 'unavailable' | 'empty' | 'failed' | 'ready';
  catalog: ReturnType<typeof projectCatalog>; admin: ReturnType<typeof projectBoundAdmin>;
}>;
export interface SyntheticReadProvider {
  readonly kind: 'synthetic-snapshot';
  /** No AbortSignal, network, clock, subscription or automatic retry. */
  readonly read: (referenceTime: number) => SyntheticView;
}
/** One immutable scope version per provider. Consumers explicitly replace it with a newer scope. */
export function createSyntheticReadProvider(scope: ImportScope): SyntheticReadProvider {
  assertImportScope(scope);
  return Object.freeze({ kind: 'synthetic-snapshot', read(referenceTime: number): SyntheticView {
    const catalog = projectCatalog(scope.state, referenceTime), admin = projectBoundAdmin(scope, referenceTime);
    const outcomes = scope.imports.map(item => item.receipt).filter(item => item !== null);
    const failed = outcomes.some(item => ['rejected', 'conflict', 'cancelled'].includes(item.outcome));
    const unavailable = !scope.state.sources.length && (outcomes.some(item => item.code === 'UNAVAILABLE') || (!scope.imports.length && scope.unknownReceipt === null));
    const status = scope.imports.some(item => item.phase === 'loading') ? 'loading' : unavailable ? 'unavailable' :
      failed || scope.unknownReceipt !== null ? 'failed' : catalog.offers.length === 0 ? 'empty' : 'ready';
    return Object.freeze({ source: Object.freeze({ kind: 'synthetic-snapshot', scopeId: scope.id, live: false }), status, catalog, admin });
  } });
}
export const providerCompatibility = Object.freeze({
  legacyCatalog: Object.freeze({ status: 'incompatible' as const, required: Object.freeze(['namespaced identities', 'explicit currency/minor units', 'advertised basis points', 'observation/expiry/freshness']) }),
  legacyPartnerDirectory: Object.freeze({ status: 'incompatible' as const, required: Object.freeze(['structured tuple identity without truncation/hash', 'source classification']) }),
  legacyAdmin: Object.freeze({ status: 'incompatible' as const, required: Object.freeze(['synthetic source discriminant', 'bound import diagnostics', 'currency-aware rendering', 'source/freshness labels']) }),
  futureSynthetic: Object.freeze({ status: 'compatible' as const, kind: 'synthetic-snapshot' as const }),
});
