import React, { useMemo, useState } from 'react';
import { View, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, Image, ActivityIndicator } from 'react-native';
import { AppText as Text, Button, Chip, IconButton, LoadingState, palette, radii, sizes, space } from '@city-market/mobile-ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { AlertTriangle, ImagePlus, Search, Send, Save, Trash2, X } from 'lucide-react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import {
  MARKETING_IMAGE_MAX_BYTES,
  MARKETING_IMAGE_RULES,
  MARKETING_LIMITS,
  MarketingImagePurpose,
  MeasurementType,
  OfferDiscountType,
  OfferStatus,
  checkMarketingImage,
  isMarketingConflict,
  maxOfferWindowMs,
  memIsoToLocalInput,
  memLocalInputToIso,
  offerWindowProblem,
  previewOfferLine,
  type MerchantCampaign,
  type MerchantOffer,
  type MerchantOfferInput,
  type VendorProduct,
} from '@city-market/shared';
import CustomHeader from '../components/common/CustomHeader';
import QueryError from '../components/common/QueryError';
import { useAuth } from '../app/AuthContext';
import { ProductService } from '../services/api/productService';
import { merchantMarketing, uploadOfferImage } from '../services/api/marketingService';
import { money, offerErrorKey, offerKeys, pickLang } from '../features/offers/offerBits';

interface Line {
  vendorProductId: string;
  discountType: OfferDiscountType;
  value: string;
}

const RULE = MARKETING_IMAGE_RULES[MarketingImagePurpose.OFFER_IMAGE];
const PRODUCTS_PAGE = 500;
const textOrNull = (s: string) => (s.trim() ? s.trim() : null);
const toText = (ms: number) => memIsoToLocalInput(new Date(ms).toISOString()).replace('T', ' ');
const fromText = (s: string) => {
  const iso = memLocalInputToIso(s.trim().replace(' ', 'T'));
  return iso ? Date.parse(iso) : NaN;
};

const defaultWindow = (c: MerchantCampaign, now: number) => {
  const start = Math.max(Math.ceil((now + 5 * 60_000) / 900_000) * 900_000, Date.parse(c.startsAt));
  const end = Math.min(Date.parse(c.endsAt), start + maxOfferWindowMs(c.offerKind));
  return { start, end };
};

const Field = ({ label, children, error }: { label: string; children: React.ReactNode; error?: string | null }) => (
  <View style={styles.field}>
    <Text variant="label" color={palette.text}>
      {label}
    </Text>
    {children}
    {error ? (
      <Text variant="caption" color={palette.error}>
        {error}
      </Text>
    ) : null}
  </View>
);

export const OfferForm = ({ campaign, existing, onDone }: { campaign: MerchantCampaign; existing: MerchantOffer | null; onDone: (o: MerchantOffer) => void }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const isAr = lang.startsWith('ar');
  const { vendor } = useAuth();
  const queryClient = useQueryClient();

  const [initial] = useState(() => defaultWindow(campaign, Date.now()));
  const [startsAt, setStartsAt] = useState(toText(existing ? Date.parse(existing.startsAt) : initial.start));
  const [endsAt, setEndsAt] = useState(toText(existing ? Date.parse(existing.endsAt) : initial.end));
  const [titleAr, setTitleAr] = useState(existing?.titleAr ?? '');
  const [titleEn, setTitleEn] = useState(existing?.titleEn ?? '');
  const [descriptionAr, setDescriptionAr] = useState(existing?.descriptionAr ?? '');
  const [descriptionEn, setDescriptionEn] = useState(existing?.descriptionEn ?? '');
  const [image, setImage] = useState<{ key: string; url: string | null } | null>(existing?.imageKey ? { key: existing.imageKey, url: existing.imageUrl } : null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>(
    existing?.items.map(i => ({ vendorProductId: i.vendorProductId, discountType: i.discountType, value: String(i.discountValue) })) ?? [],
  );
  const [search, setSearch] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);

  const products = useQuery({
    queryKey: offerKeys.products(vendor?.id ?? ''),
    queryFn: async () => (await ProductService.getVendorProducts(vendor!.id, 1, PRODUCTS_PAGE))?.data ?? [],
    enabled: !!vendor?.id,
  });
  const byId = useMemo(() => new Map((products.data ?? []).map(p => [p.id.toLowerCase(), p])), [products.data]);
  const categories = campaign.eligibleCategoryIds.map(c => c.toLowerCase());
  const eligible = (p: VendorProduct) => categories.length === 0 || (!!p.globalCategoryId && categories.includes(p.globalCategoryId.toLowerCase()));
  const chosen = new Set(lines.map(l => l.vendorProductId.toLowerCase()));
  const maxLines = Math.min(MARKETING_LIMITS.maxItemsPerOffer, campaign.maxProductsPerVendor ?? MARKETING_LIMITS.maxItemsPerOffer);
  const candidates = search.trim()
    ? (products.data ?? []).filter(p => eligible(p) && !chosen.has(p.id.toLowerCase()) && p.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 20)
    : [];

  const priced = lines.map(l => {
    const p = byId.get(l.vendorProductId.toLowerCase());
    return { line: l, product: p ?? null, preview: p ? previewOfferLine(Number(p.price), { discountType: l.discountType, value: Number(l.value) }, campaign) : null };
  });
  const windowProblem = offerWindowProblem(fromText(startsAt), fromText(endsAt), campaign);
  const blocked = lines.length === 0 || lines.length > maxLines || !!windowProblem || priced.some(x => !x.product || !x.preview?.ok) || imageBusy || products.isLoading;
  const live = existing && (existing.status === OfferStatus.APPROVED || existing.status === OfferStatus.PAUSED);

  const save = useMutation({
    mutationFn: (submit: boolean) => {
      const input: MerchantOfferInput = {
        campaignId: campaign.id,
        startsAt: new Date(fromText(startsAt)).toISOString(),
        endsAt: new Date(fromText(endsAt)).toISOString(),
        titleAr: textOrNull(titleAr),
        titleEn: textOrNull(titleEn),
        descriptionAr: textOrNull(descriptionAr),
        descriptionEn: textOrNull(descriptionEn),
        imageKey: image?.key ?? null,
        items: lines.map(l => ({ vendorProductId: l.vendorProductId, discountType: l.discountType, value: Number(l.value) })),
      };
      return existing ? merchantMarketing.updateOffer(existing.id, input, existing.revision, submit) : merchantMarketing.createOffer(input, submit);
    },
    onSuccess: (offer, submit) => {
      queryClient.invalidateQueries({ queryKey: offerKeys.root });
      queryClient.setQueryData(offerKeys.offer(offer.id), offer);
      Toast.show({ type: 'success', text1: t(submit ? 'offers.submitted' : 'offers.saved') });
      onDone(offer);
    },
    onError: err => {
      if (isMarketingConflict(err)) queryClient.invalidateQueries({ queryKey: offerKeys.root });
      setServerError(t(isMarketingConflict(err) ? 'offers.errors.revision_conflict' : offerErrorKey(err), { defaultValue: t('offers.errors.generic') }));
    },
  });

  const pickImage = async () => {
    setImageError(null);
    const res = await launchImageLibrary({ mediaType: 'photo', quality: 0.9, maxWidth: 2000, maxHeight: 2000 });
    const asset = res.assets?.[0];
    if (res.didCancel || !asset?.uri) return;
    if (asset.fileSize && asset.fileSize > MARKETING_IMAGE_MAX_BYTES) return setImageError(t('offers.errors.image_too_large'));
    const problem = asset.width && asset.height ? checkMarketingImage(MarketingImagePurpose.OFFER_IMAGE, asset.width, asset.height) : null;
    if (problem) return setImageError(t(`offers.errors.${problem}`));
    setImageBusy(true);
    try {
      const r = await uploadOfferImage({ uri: asset.uri, type: asset.type, fileName: asset.fileName, fileSize: asset.fileSize });
      setImage({ key: r.key, url: r.url });
    } catch (err) {
      setImageError(t(offerErrorKey(err), { defaultValue: t('offers.errors.generic') }));
    } finally {
      setImageBusy(false);
    }
  };

  const setLine = (i: number, patch: Partial<Line>) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const add = (p: VendorProduct) => {
    if (lines.length >= maxLines) return;
    setLines(ls => [...ls, { vendorProductId: p.id, discountType: OfferDiscountType.PERCENTAGE, value: String(Math.max(campaign.minDiscountPct, 10)) }]);
    setSearch('');
  };
  const unit = (p: VendorProduct) => (p.measurementType === MeasurementType.WEIGHT ? t('offers.per_kg') : t('offers.per_unit'));
  const align = { textAlign: isAr ? ('right' as const) : ('left' as const) };
  const busy = save.isPending;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.info}>
          <Text variant="bodyStrong" color={palette.text}>
            {pickLang(lang, campaign.titleAr, campaign.titleEn)}
          </Text>
          <Text variant="caption" color={palette.textSecondary}>
            {t('offers.campaign_rules', {
              min: campaign.minDiscountPct,
              max: Math.min(campaign.maxDiscountPct, MARKETING_LIMITS.maxDiscountPct),
              days: Math.round(maxOfferWindowMs(campaign.offerKind) / 86_400_000) || 1,
            })}
            {campaign.offerKind === 'FLASH' ? ` · ${t('offers.flash_rule')}` : ''}
            {campaign.maxProductsPerVendor !== null ? ` · ${t('offers.product_limit', { n: campaign.maxProductsPerVendor })}` : ''}
          </Text>
        </View>

        {live ? (
          <View style={styles.warning}>
            <AlertTriangle size={16} color={palette.warning} />
            <Text variant="caption" color={palette.text} style={styles.flex}>
              {t('offers.edit_live_warning')}
            </Text>
          </View>
        ) : null}

        <Field label={t('offers.fields.starts_at')}>
          <TextInput style={[styles.input, align]} value={startsAt} onChangeText={setStartsAt} placeholder="2027-01-31 18:00" autoCapitalize="none" accessibilityLabel={t('offers.fields.starts_at')} />
        </Field>
        <Field label={t('offers.fields.ends_at')} error={windowProblem ? t(`offers.errors.${windowProblem}`) : null}>
          <TextInput style={[styles.input, align]} value={endsAt} onChangeText={setEndsAt} placeholder="2027-02-07 23:59" autoCapitalize="none" accessibilityLabel={t('offers.fields.ends_at')} />
          <Text variant="micro" color={palette.textMuted}>
            {t('offers.date_hint')}
          </Text>
        </Field>

        <Text variant="label" color={palette.text}>
          {t('offers.products')} ({lines.length}/{maxLines})
        </Text>
        {priced.length === 0 ? (
          <Text variant="caption" color={palette.textMuted}>
            {t('offers.no_products_yet')}
          </Text>
        ) : null}
        {priced.map(({ line, product, preview }, i) => (
          <View key={line.vendorProductId} style={styles.line} testID="offer-line">
            <View style={styles.lineTop}>
              <View style={styles.flex}>
                <Text variant="bodyStrong" color={palette.text} numberOfLines={2}>
                  {product?.name ?? existing?.items.find(x => x.vendorProductId === line.vendorProductId)?.productName ?? '—'}
                </Text>
                {product ? (
                  <Text variant="caption" color={palette.textMuted}>
                    {t('offers.fields.regular_price')}: {money(Number(product.price), lang)} {unit(product)}
                  </Text>
                ) : null}
              </View>
              <IconButton icon={Trash2} variant="plain" size={36} accessibilityLabel={t('offers.remove_product')} onPress={() => setLines(ls => ls.filter((_, j) => j !== i))} />
            </View>
            <View style={styles.lineControls}>
              <Chip label={t('offers.discount_type.PERCENTAGE')} selected={line.discountType === OfferDiscountType.PERCENTAGE} onPress={() => setLine(i, { discountType: OfferDiscountType.PERCENTAGE })} />
              <Chip label={t('offers.discount_type.FIXED_PRICE')} selected={line.discountType === OfferDiscountType.FIXED_PRICE} onPress={() => setLine(i, { discountType: OfferDiscountType.FIXED_PRICE })} />
              <TextInput
                style={[styles.input, styles.value]}
                keyboardType="decimal-pad"
                value={line.value}
                onChangeText={v => setLine(i, { value: v.replace(',', '.') })}
                accessibilityLabel={t('offers.fields.value')}
                testID="offer-line-value"
              />
            </View>
            <Text variant="caption" color={!product || !preview?.ok ? palette.error : palette.success} testID="offer-line-preview">
              {!product
                ? t('offers.errors.offer_product_not_found')
                : preview?.ok
                  ? `${t('offers.fields.sale_price')}: ${money(preview.salePrice, lang)} (−${preview.discountPct}%)`
                  : t(`offers.errors.${preview?.error}`, { defaultValue: t('offers.errors.generic') })}
            </Text>
          </View>
        ))}

        {lines.length < maxLines ? (
          <View style={styles.picker}>
            <View style={styles.search}>
              <Search size={16} color={palette.textMuted} />
              <TextInput style={[styles.searchInput, align]} placeholder={t('offers.search_products')} value={search} onChangeText={setSearch} accessibilityLabel={t('offers.search_products')} />
            </View>
            {products.isLoading ? <ActivityIndicator color={palette.primary} /> : null}
            {products.error ? (
              <Text variant="caption" color={palette.error}>
                {t(offerErrorKey(products.error), { defaultValue: t('offers.errors.generic') })}
              </Text>
            ) : null}
            {search.trim() && !products.isLoading && candidates.length === 0 ? (
              <Text variant="caption" color={palette.textMuted}>
                {categories.length > 0 ? t('offers.no_eligible_products') : t('offers.no_products_found')}
              </Text>
            ) : null}
            {candidates.map(p => (
              <Pressable key={p.id} style={({ pressed }) => [styles.candidate, pressed && styles.pressed]} onPress={() => add(p)} accessibilityRole="button" accessibilityLabel={p.name}>
                <Text variant="body" color={palette.text} numberOfLines={1} style={styles.flex}>
                  {p.name}
                  {!p.isAvailable ? ` · ${t('offers.unavailable')}` : ''}
                </Text>
                <Text variant="caption" color={palette.textMuted}>
                  {money(Number(p.price), lang)} {unit(p)}
                </Text>
              </Pressable>
            ))}
            {categories.length > 0 ? (
              <Text variant="micro" color={palette.textMuted}>
                {t('offers.categories_limited')}
              </Text>
            ) : null}
          </View>
        ) : null}

        <Field label={t('offers.fields.title_ar')}>
          <TextInput style={[styles.input, styles.rtl]} maxLength={150} value={titleAr} onChangeText={setTitleAr} accessibilityLabel={t('offers.fields.title_ar')} />
        </Field>
        <Field label={t('offers.fields.title_en')}>
          <TextInput style={[styles.input, styles.ltr]} maxLength={150} value={titleEn} onChangeText={setTitleEn} accessibilityLabel={t('offers.fields.title_en')} />
        </Field>
        <Field label={t('offers.fields.description_ar')}>
          <TextInput style={[styles.input, styles.multiline, styles.rtl]} multiline maxLength={1000} value={descriptionAr} onChangeText={setDescriptionAr} />
        </Field>
        <Field label={t('offers.fields.description_en')}>
          <TextInput style={[styles.input, styles.multiline, styles.ltr]} multiline maxLength={1000} value={descriptionEn} onChangeText={setDescriptionEn} />
        </Field>

        <Field label={t('offers.fields.image')} error={imageError}>
          <View style={styles.imageRow}>
            <View style={styles.imageBox}>
              {imageBusy ? <ActivityIndicator color={palette.primary} /> : image?.url ? <Image source={{ uri: image.url }} style={styles.image} /> : <ImagePlus size={24} color={palette.textMuted} />}
            </View>
            <View style={styles.imageActions}>
              <Button label={image ? t('offers.image.replace') : t('offers.image.upload')} icon={ImagePlus} variant="outline" size="sm" disabled={imageBusy || busy} onPress={pickImage} />
              {image ? <Button label={t('offers.image.remove')} icon={X} variant="ghost" size="sm" disabled={imageBusy || busy} onPress={() => setImage(null)} /> : null}
            </View>
          </View>
          <Text variant="micro" color={palette.textMuted}>
            {t('offers.image.rule', { ratio: RULE.aspectLabel, width: RULE.minWidth, height: RULE.minHeight, mb: Math.round(MARKETING_IMAGE_MAX_BYTES / 1024 / 1024) })}
          </Text>
        </Field>

        <Text variant="caption" color={palette.textSecondary}>
          {t('offers.funding_note')}
        </Text>

        {serverError ? (
          <View style={styles.serverError}>
            <Text variant="body" color={palette.error}>
              {serverError}
            </Text>
          </View>
        ) : null}

        <Button label={t('offers.submit_for_review')} icon={Send} size="lg" fullWidth disabled={blocked || busy} loading={busy && save.variables === true} onPress={() => {
            setServerError(null);
            save.mutate(true);
          }} />
        <Button label={t('offers.save_draft')} icon={Save} variant="outline" fullWidth disabled={blocked || busy} loading={busy && save.variables === false} onPress={() => {
            setServerError(null);
            save.mutate(false);
          }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

// Params: { campaignId, offerId? } (editing reads both fresh: the campaign's rules and the offer's revision)
const OfferFormScreen = ({ navigation, route }: any) => {
  const { t } = useTranslation();
  const { campaignId, offerId } = route.params as { campaignId: string; offerId?: string };
  const campaign = useQuery({ queryKey: offerKeys.campaign(campaignId), queryFn: () => merchantMarketing.getCampaign(campaignId) });
  const offer = useQuery({ queryKey: offerKeys.offer(offerId ?? ''), queryFn: () => merchantMarketing.getOffer(offerId!), enabled: !!offerId });
  const loading = campaign.isLoading || (!!offerId && offer.isLoading);
  const error = campaign.error ?? (offerId ? offer.error : null);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <CustomHeader title={offerId ? t('offers.edit_title') : t('offers.new_title')} showBack />
      {loading ? (
        <LoadingState />
      ) : error || !campaign.data ? (
        <QueryError error={error} onRetry={() => {
            campaign.refetch();
            if (offerId) offer.refetch();
          }} />
      ) : (
        <OfferForm campaign={campaign.data} existing={offer.data ?? null} onDone={o => navigation.replace('OfferDetail', { id: o.id })} />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.background },
  flex: { flex: 1 },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.huge },
  info: { gap: space.xs, padding: space.md, borderRadius: radii.md, backgroundColor: palette.surfaceMuted },
  warning: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radii.md, backgroundColor: palette.warningSoft },
  field: { gap: space.xs },
  input: {
    minHeight: sizes.input,
    backgroundColor: palette.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: palette.borderStrong,
    paddingHorizontal: space.lg,
    fontSize: 15,
    color: palette.text,
  },
  rtl: { textAlign: 'right' },
  ltr: { textAlign: 'left' },
  multiline: { minHeight: 80, paddingTop: space.md, textAlignVertical: 'top' },
  line: { gap: space.sm, padding: space.md, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  lineTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  lineControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  value: { minWidth: 90, textAlign: 'center' },
  picker: { gap: space.sm, padding: space.md, borderRadius: radii.lg, backgroundColor: palette.surface },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderRadius: radii.md, borderWidth: 1, borderColor: palette.borderStrong },
  searchInput: { flex: 1, fontSize: 15, color: palette.text, paddingVertical: space.sm },
  candidate: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
  pressed: { opacity: 0.8 },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  imageBox: { width: 88, height: 88, borderRadius: radii.md, backgroundColor: palette.surfaceMuted, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  imageActions: { gap: space.xs },
  serverError: { padding: space.md, borderRadius: radii.md, backgroundColor: palette.errorSoft },
});

export default OfferFormScreen;
