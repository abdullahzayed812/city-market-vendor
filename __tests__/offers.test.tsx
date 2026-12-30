import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// MEM Phase 2 / Phase D: offers in the Vendor app (rules are tested in @city-market/shared and
// marketing-service; here: what the store sees and what it sends).

jest.mock('../src/services/api/marketingService', () => ({
  merchantMarketing: {
    listCampaigns: jest.fn(),
    getCampaign: jest.fn(),
    listOffers: jest.fn(),
    getOffer: jest.fn(),
    createOffer: jest.fn(),
    updateOffer: jest.fn(),
    offerAction: jest.fn(),
    previewOffer: jest.fn(),
  },
  uploadOfferImage: jest.fn(),
}));
jest.mock('../src/services/api/productService', () => ({
  ProductService: {
    getVendorProducts: jest.fn(async () => ({
      data: [
        { id: 'p-milk', vendorId: 'v1', name: 'Milk 1L', price: 50, measurementType: 'UNIT', globalCategoryId: 'cat-dairy', isAvailable: true },
        { id: 'p-beef', vendorId: 'v1', name: 'Beef', price: 400, measurementType: 'WEIGHT', globalCategoryId: 'cat-meat', isAvailable: true },
      ],
      total: 2,
    })),
  },
}));
jest.mock('../src/app/AuthContext', () => ({ useAuth: () => ({ vendor: { id: 'v1' } }) }));
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: jest.fn(), launchCamera: jest.fn() }));
jest.mock('react-native-toast-message', () => ({ __esModule: true, default: { show: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
}));

import i18n from '../src/locales/i18n';
import { OfferForm } from '../src/screens/OfferFormScreen';
import OfferDetailScreen from '../src/screens/OfferDetailScreen';
import OffersScreen from '../src/screens/OffersScreen';

const mockApi: Record<string, jest.Mock> = jest.requireMock('../src/services/api/marketingService').merchantMarketing;

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const campaign = (over: any = {}) => ({
  id: 'c1',
  titleAr: 'رمضان',
  titleEn: 'Ramadan deals',
  descriptionAr: null,
  descriptionEn: 'Big week',
  instructionsAr: null,
  instructionsEn: null,
  termsAr: null,
  termsEn: null,
  bannerImageUrl: null,
  offerKind: 'STANDARD',
  startsAt: iso(Date.now() - DAY),
  endsAt: iso(Date.now() + 20 * DAY),
  participationDeadline: iso(Date.now() + 10 * DAY),
  minDiscountPct: 10,
  maxDiscountPct: 30,
  maxProductsPerVendor: null,
  eligibleVendorTypes: [],
  eligibleCategoryIds: [],
  submissionBlock: null,
  ...over,
});
const offer = (over: any = {}) => ({
  id: 'o1',
  campaignId: 'c1',
  campaign: { id: 'c1', titleAr: 'رمضان', titleEn: 'Ramadan deals', offerKind: 'STANDARD', endsAt: iso(Date.now() + 20 * DAY) },
  vendorId: 'v1',
  status: 'APPROVED',
  displayStatus: 'ACTIVE',
  revision: 3,
  startsAt: iso(Date.now() - DAY),
  endsAt: iso(Date.now() + 5 * DAY),
  titleAr: null,
  titleEn: 'Milk week',
  descriptionAr: null,
  descriptionEn: null,
  imageKey: null,
  imageUrl: null,
  pauseReason: null,
  reviewNote: null,
  reviewedAt: null,
  submittedAt: iso(Date.now() - 2 * DAY),
  updatedAt: iso(Date.now()),
  items: [{ id: 'i1', vendorProductId: 'p-milk', productName: 'Milk 1L', globalCategoryId: null, measurementType: 'UNIT', discountType: 'PERCENTAGE', discountValue: 20, referencePrice: 50, salePrice: 40, discountPct: 20 }],
  history: [],
  ...over,
});

let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
const textOf = (n: any): string =>
  typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(textOf).join('') : n?.props?.children !== undefined ? textOf(n.props.children) : '';
const allText = () =>
  renderer!.root
    .findAllByType(Text)
    .map(n => textOf(n.props.children))
    .join('\n');
const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => new Promise<void>(r => setTimeout(r, 0)));
};
const render = async (el: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    renderer = ReactTestRenderer.create(<QueryClientProvider client={qc}>{el}</QueryClientProvider>);
  });
  await settle();
};
// A pressable (button, chip, row) as its host view (one per pressable), by its accessibility
// label or its visible text; disabled from its accessibility state, pressed via its onPress
const allTextOf = (n: any) =>
  n
    .findAllByType(Text)
    .map((x: any) => textOf(x.props.children))
    .join('');
const pressables = (label: string) =>
  renderer!.root.findAll(
    (n: any) =>
      typeof n.type === 'string' &&
      n.props.accessibilityRole === 'button' &&
      (n.props.accessibilityLabel === label || (!n.props.accessibilityLabel && allTextOf(n) === label)),
  );
const button = (label: string) => pressables(label)[0];
const onPressOf = (host: any) => {
  for (let n = host; n; n = n.parent) if (typeof n.props?.onPress === 'function') return n.props.onPress;
  throw new Error('not pressable');
};
const press = async (label: string) => {
  await act(async () => onPressOf(button(label))());
  await settle();
};
const typeInto = async (pred: (n: any) => boolean, v: string) => {
  await act(async () => renderer!.root.findAll(n => pred(n) && typeof n.props.onChangeText === 'function')[0].props.onChangeText(v));
  await settle();
};
const lineValue = (v: string) => typeInto(n => n.props.testID === 'offer-line-value', v);
const preview = () => textOf(renderer!.root.find(n => n.props.testID === 'offer-line-preview' && n.type === Text).props.children);
const disabled = (label: string) => !!button(label).props.accessibilityState?.disabled;

beforeAll(async () => {
  await i18n.changeLanguage('en');
});
beforeEach(() => {
  Object.values(mockApi).forEach(f => f.mockReset());
});
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

test('create: search a product, see the offer price, submit for review', async () => {
  const onDone = jest.fn();
  mockApi.createOffer.mockResolvedValue(offer({ status: 'PENDING_REVIEW', displayStatus: 'PENDING_REVIEW' }));
  await render(<OfferForm campaign={campaign() as any} existing={null} onDone={onDone} />);
  expect(disabled('Submit for review')).toBe(true); // no products yet
  await typeInto(n => n.props.accessibilityLabel === 'Search your products…', 'milk');
  await press('Milk 1L');
  await lineValue('20');
  expect(preview()).toContain('40.00');
  expect(preview()).toContain('−20%');
  expect(disabled('Submit for review')).toBe(false);
  await press('Submit for review');
  expect(mockApi.createOffer).toHaveBeenCalledTimes(1);
  const [input, submit] = mockApi.createOffer.mock.calls[0];
  expect(submit).toBe(true);
  expect(input).toMatchObject({ campaignId: 'c1', imageKey: null, titleEn: null, items: [{ vendorProductId: 'p-milk', discountType: 'PERCENTAGE', value: 20 }] });
  expect(Date.parse(input.endsAt)).toBeGreaterThan(Date.parse(input.startsAt));
  expect(onDone).toHaveBeenCalled();
});

test('outside the campaign range, or not below the regular price: explained and not sendable', async () => {
  await render(<OfferForm campaign={campaign() as any} existing={null} onDone={jest.fn()} />);
  await typeInto(n => n.props.accessibilityLabel === 'Search your products…', 'beef');
  await press('Beef');
  await lineValue('45');
  expect(preview()).toBe("Discount above the campaign's maximum.");
  expect(disabled('Submit for review')).toBe(true);
  await press('Offer price');
  await lineValue('400');
  expect(preview()).toBe('The offer price must be below the regular price.');
  await lineValue('320');
  expect(preview()).toContain('320.00');
  expect(disabled('Submit for review')).toBe(false);
});

test('a window outside the campaign is explained', async () => {
  await render(<OfferForm campaign={campaign() as any} existing={null} onDone={jest.fn()} />);
  await typeInto(n => n.props.accessibilityLabel === 'Ends', '2099-01-01 00:00');
  expect(allText()).toContain("The offer must run within the campaign's dates.");
});

test('a live offer: pause and withdraw, no submit; pause sends the revision', async () => {
  let current = offer();
  mockApi.getOffer.mockImplementation(async () => current);
  mockApi.offerAction.mockImplementation(async () => {
    current = offer({ status: 'PAUSED', displayStatus: 'PAUSED', pauseReason: 'VENDOR', revision: 4 });
    return current;
  });
  await render(<OfferDetailScreen navigation={{ navigate: jest.fn() }} route={{ params: { id: 'o1' } }} />);
  expect(button('Withdraw')).toBeTruthy();
  expect(button('Submit for review')).toBeUndefined();
  await press('Pause');
  expect(mockApi.offerAction).toHaveBeenCalledWith('o1', 'pause', 3);
  expect(button('Resume')).toBeTruthy();
});

test('paused because a price changed: explained, no resume; edit and resubmit opens the form', async () => {
  const navigate = jest.fn();
  mockApi.getOffer.mockResolvedValue(offer({ status: 'PAUSED', displayStatus: 'PAUSED', pauseReason: 'PRICE_CHANGED' }));
  await render(<OfferDetailScreen navigation={{ navigate }} route={{ params: { id: 'o1' } }} />);
  expect(allText()).toContain("A product's price changed after approval");
  expect(button('Resume')).toBeUndefined();
  await press('Edit and resubmit');
  expect(navigate).toHaveBeenCalledWith('OfferForm', { campaignId: 'c1', offerId: 'o1' });
});

test('campaigns: a campaign the store cannot join says why; another opens the form', async () => {
  const navigate = jest.fn();
  mockApi.listCampaigns.mockResolvedValue([campaign(), campaign({ id: 'c2', titleEn: 'Closed', submissionBlock: 'vendor_not_eligible' })]);
  mockApi.listOffers.mockResolvedValue({ total: 0, items: [] });
  await render(<OffersScreen navigation={{ navigate }} route={{ params: { tab: 'campaigns' } }} />);
  expect(allText()).toContain("Your store isn't eligible for this campaign.");
  const creates = pressables('Create offer');
  expect(creates).toHaveLength(2);
  expect(creates[1].props.accessibilityState?.disabled).toBe(true);
  await act(async () => onPressOf(creates[0])());
  expect(navigate).toHaveBeenCalledWith('OfferForm', { campaignId: 'c1' });
});

test('push taps open the offer or the campaigns', () => {
  const fs = jest.requireActual('fs') as { readFileSync: (p: string, e: string) => string };
  const dir = expect.getState().testPath!.replace(/[\\/][^\\/]+$/, '');
  const src = fs.readFileSync(`${dir}/../src/hooks/useNotifications.ts`, 'utf8');
  expect(src).toMatch(/type === 'MARKETING_OFFER'[\s\S]*?screen: 'OfferDetail'[\s\S]*?params: \{ id: offerId \}/);
  expect(src).toMatch(/type === 'MARKETING_CAMPAIGN'[\s\S]*?screen: 'Offers'[\s\S]*?tab: 'campaigns'/);
});
