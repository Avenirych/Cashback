/** Offline, JSON-like synthetic contract. No live feed, browser ingestion or settlement authority. */
export const LIMITS = Object.freeze({ sources: 4, sellers: 32, products: 128, offers: 256,
  removals: 416, identifier: 64, namespace: 40, text: 160, url: 256, hosts: 4,
  minorUnits: 1_000_000_000_000, freshnessMs: 86_400_000 });
export type Currency = 'GBP' | 'EUR';
/** Both supported currencies have 100 minor units per major unit. No conversion or totals. */
export interface Money { readonly currency: Currency; readonly minorUnits: number }
export interface Source { readonly namespace: string; readonly partnerId: string }
export type Kind = 'seller' | 'product' | 'offer';
export interface UrlPolicy {
  readonly source: Source;
  readonly linkHosts: readonly string[];
  readonly imageHosts: readonly string[];
}
export interface SellerInput { readonly externalId: string; readonly name: string }
export interface ProductInput { readonly externalId: string; readonly sellerId: string; readonly name: string; readonly imageUrl: string }
export interface OfferInput {
  readonly externalId: string; readonly productId: string; readonly sellerId: string;
  readonly price: Money;
  /** Integer basis points: 0..10000 inclusive = 0..100%. Advertised, not earned cashback. */
  readonly cashbackBps: number; readonly available: boolean;
  /** Exclusive UTC instant; null means no advertised validity limit. */
  readonly validUntil: string | null; readonly productUrl: string;
}
export interface Removal { readonly kind: Kind; readonly externalId: string }
export interface SnapshotInput {
  readonly version: 1; readonly source: Source;
  /** Synthetic-only monotonically increasing safe integer, not a real partner token ordering. */
  readonly revision: number; readonly observedAt: string; readonly complete: boolean;
  readonly sellers: readonly SellerInput[]; readonly products: readonly ProductInput[];
  readonly offers: readonly OfferInput[]; readonly removals: readonly Removal[];
}
export interface Seller extends SellerInput { readonly id: string }
export interface Product extends ProductInput { readonly id: string; readonly sellerIdentity: string }
export interface Offer extends OfferInput {
  readonly id: string; readonly productIdentity: string; readonly sellerIdentity: string;
  /** Preserved per offer across partial updates. */
  readonly observedAt: string;
}
export interface AcceptedSource {
  readonly source: Source; readonly id: string; readonly revision: number; readonly observedAt: string;
  readonly sellers: readonly Seller[]; readonly products: readonly Product[]; readonly offers: readonly Offer[];
}
/** Only states issued by reconciliation are accepted back by that implementation. */
export interface AcceptedState { readonly sources: readonly AcceptedSource[] }
export type Receipt = Readonly<{
  status: 'accepted' | 'no-change' | 'conflict' | 'rejected' | 'cancelled';
  code: 'ACCEPTED' | 'REPLAY' | 'REVISION_CONFLICT' | 'STALE_REVISION' | 'INVALID_INPUT' | 'INVALID_STATE' | 'CANCELLED' | 'UNAVAILABLE';
  sellers: number; products: number; offers: number;
}>;
export interface Reconciliation { readonly state: AcceptedState; readonly receipt: Receipt }
/** No AbortSignal/browser dependency. Cancellation is cooperative, never synchronous preemption. */
export interface Cancellation { readonly isCancelled: () => boolean }
