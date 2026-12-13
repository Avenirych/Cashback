import { CatalogOffer, demoCatalogProvider } from "./catalog";

export type PartnerStatus = "demo" | "not-connected" | "active";
/** IDs are opaque, stable adapter identities, never display names or array positions. */
export interface Partner { readonly id: string; readonly name: string; readonly status: PartnerStatus }
export interface PartnerSeller {
  readonly id: string;
  readonly partnerId: Partner["id"];
  readonly name: string;
  /** Exact reference to CatalogOffer.seller; not another offer/product model. */
  readonly catalogSellerKey: CatalogOffer["seller"];
}
export interface PartnerDirectory {
  readonly partners: readonly Partner[];
  readonly sellers: readonly PartnerSeller[];
}
export interface PartnerProvider { load(signal: AbortSignal): Promise<PartnerDirectory> }

// No status, including a future active directory record, authorizes commercial operations.
// A live adapter requires a separately approved backend contract and identity mapping.
export const commercialOperationsEnabled = (_partner: Partner): false => false;

export function validatePartnerDirectory(value: unknown): PartnerDirectory {
  const fail = (): never => { throw new Error("PARTNER_DIRECTORY_INVALID"); };
  const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9:._-]{0,127}$/.test(v);
  const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 160;
  if (!object(value) || !Array.isArray(value.partners) || !Array.isArray(value.sellers)) return fail();
  const partnerIds = new Set<string>(), sellerIds = new Set<string>(), keys = new Set<string>();
  const partners = value.partners.map(raw => {
    if (!object(raw) || !id(raw.id) || partnerIds.has(raw.id) || !text(raw.name) || typeof raw.status !== "string" || !["demo", "not-connected", "active"].includes(raw.status)) return fail();
    partnerIds.add(raw.id);
    return Object.freeze({ id: raw.id, name: raw.name, status: raw.status as PartnerStatus });
  });
  const sellers = value.sellers.map(raw => {
    if (!object(raw) || !id(raw.id) || sellerIds.has(raw.id) || !id(raw.partnerId) || !partnerIds.has(raw.partnerId) || !text(raw.name) || !text(raw.catalogSellerKey) || keys.has(raw.catalogSellerKey)) return fail();
    sellerIds.add(raw.id); keys.add(raw.catalogSellerKey);
    return Object.freeze({ id: raw.id, partnerId: raw.partnerId, name: raw.name, catalogSellerKey: raw.catalogSellerKey });
  });
  return Object.freeze({ partners: Object.freeze(partners), sellers: Object.freeze(sellers) });
}

export const demoPartnerProvider: PartnerProvider = {
  async load(signal) {
    const offers = await demoCatalogProvider.load(signal);
    if (signal.aborted) throw new Error("PARTNER_DIRECTORY_CANCELLED");
    const keys = Array.from(new Set(offers.map(offer => offer.seller))).sort();
    return validatePartnerDirectory({
      partners: keys.map(key => ({ id: `demo:partner:${key}`, name: key, status: "demo" })),
      sellers: keys.map(key => ({ id: `demo:seller:${key}`, partnerId: `demo:partner:${key}`, name: key, catalogSellerKey: key })),
    });
  },
};
export function resolveCatalogSeller(offer: Pick<CatalogOffer, "seller">, directory: PartnerDirectory) {
  const matches = directory.sellers.filter(seller => seller.catalogSellerKey === offer.seller);
  if (matches.length !== 1) return null;
  const seller = matches[0], partners = directory.partners.filter(partner => partner.id === seller.partnerId);
  return partners.length === 1 ? { seller, partner: partners[0] } : null;
}
