import { MarketingMerchantQueryKeys, OfferDisplayStatus } from '@city-market/shared';
import type { Tone } from '@city-market/mobile-ui';

export const offerKeys = {
  root: [MarketingMerchantQueryKeys.root] as const,
  campaigns: () => [MarketingMerchantQueryKeys.root, 'campaigns'] as const,
  campaign: (id: string) => [MarketingMerchantQueryKeys.root, 'campaign', id] as const,
  offers: (filter: string) => [MarketingMerchantQueryKeys.root, 'offers', filter] as const,
  offer: (id: string) => [MarketingMerchantQueryKeys.root, 'offer', id] as const,
  products: (vendorId: string) => ['vendorProducts', 'offer-picker', vendorId] as const,
};

export const OFFER_TONE: Record<string, Tone> = {
  [OfferDisplayStatus.DRAFT]: 'neutral',
  [OfferDisplayStatus.PENDING_REVIEW]: 'info',
  [OfferDisplayStatus.APPROVED]: 'success',
  [OfferDisplayStatus.SCHEDULED]: 'success',
  [OfferDisplayStatus.ACTIVE]: 'success',
  [OfferDisplayStatus.REJECTED]: 'error',
  [OfferDisplayStatus.PAUSED]: 'warning',
  [OfferDisplayStatus.EXPIRED]: 'neutral',
  [OfferDisplayStatus.WITHDRAWN]: 'neutral',
};

/** i18n key of an API error (offers.errors.*); generic when unknown. */
export const offerErrorKey = (error: unknown): string => {
  const code = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  const raw = typeof code === 'string' ? code : error instanceof Error ? error.message : '';
  return raw ? `offers.errors.${raw}` : 'offers.errors.generic';
};

/** The text in the UI language (Arabic or English), the other one as a fallback. */
export const pickLang = (lang: string, ar: string | null | undefined, en: string | null | undefined) =>
  (lang.startsWith('ar') ? ar || en : en || ar) ?? '';

export const fmtDateTime = (iso: string | null | undefined, lang: string) => (iso ? new Date(iso).toLocaleString(lang) : '—');

export const money = (n: number, lang: string) =>
  new Intl.NumberFormat(lang.startsWith('ar') ? 'ar-EG' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
