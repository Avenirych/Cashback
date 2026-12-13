export const adminSections = ['dashboard', 'moderation', 'users', 'catalog', 'partners', 'audit'] as const;
export type AdminSection = typeof adminSections[number];
export type SectionStatus = 'loading' | 'ready' | 'empty' | 'error' | 'denied' | 'unavailable';
/** Presentation capabilities never replace server authorization. No write grants. */
export interface AdminCapabilities { readonly moderation: boolean }
export const deniedCapabilities: AdminCapabilities = Object.freeze({ moderation: false });
export interface ConfirmedMetric { readonly value: number; readonly source: string; readonly receivedAt: string }
