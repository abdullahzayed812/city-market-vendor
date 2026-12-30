import React, { useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, ScrollView, Pressable, Image } from 'react-native';
import { AppText as Text, Button, Chip, StatusBadge, EmptyState, LoadingState, palette, radii, space, elevation } from '@city-market/mobile-ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { BadgePercent, Megaphone, Plus, Zap } from 'lucide-react-native';
import { OfferPauseReason, OfferStatus, type MarketingOffer, type MerchantCampaign } from '@city-market/shared';
import CustomHeader from '../components/common/CustomHeader';
import QueryError from '../components/common/QueryError';
import { merchantMarketing } from '../services/api/marketingService';
import { OFFER_TONE, fmtDateTime, offerKeys, pickLang } from '../features/offers/offerBits';

const FILTERS: Array<{ key: string; statuses?: OfferStatus[] }> = [
  { key: 'ALL' },
  { key: 'DRAFT', statuses: [OfferStatus.DRAFT] },
  { key: 'PENDING_REVIEW', statuses: [OfferStatus.PENDING_REVIEW] },
  { key: 'APPROVED', statuses: [OfferStatus.APPROVED] },
  { key: 'PAUSED', statuses: [OfferStatus.PAUSED] },
  { key: 'REJECTED', statuses: [OfferStatus.REJECTED] },
  { key: 'WITHDRAWN', statuses: [OfferStatus.WITHDRAWN] },
];

const OfferRow = React.memo(({ o, onPress }: { o: MarketingOffer; onPress: () => void }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const title = pickLang(lang, o.titleAr, o.titleEn) || pickLang(lang, o.campaign?.titleAr, o.campaign?.titleEn);
  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && styles.pressed]} onPress={onPress} accessibilityRole="button" accessibilityLabel={title} testID="offer-row">
      <View style={styles.rowTop}>
        <Text variant="bodyStrong" color={palette.text} numberOfLines={2} style={styles.flex}>
          {title}
        </Text>
        <StatusBadge size="sm" tone={OFFER_TONE[o.displayStatus]} label={t(`offers.status.${o.displayStatus}`)} />
      </View>
      <Text variant="caption" color={palette.textMuted}>
        {t('offers.items_n', { count: o.items.length })} · {fmtDateTime(o.startsAt, lang)} → {fmtDateTime(o.endsAt, lang)}
      </Text>
      {o.status === OfferStatus.PAUSED && o.pauseReason === OfferPauseReason.PRICE_CHANGED ? (
        <Text variant="caption" color={palette.warning}>
          {t('offers.pause_reason.PRICE_CHANGED')}
        </Text>
      ) : null}
      {o.status === OfferStatus.REJECTED && o.reviewNote ? (
        <Text variant="caption" color={palette.error} numberOfLines={2}>
          {o.reviewNote}
        </Text>
      ) : null}
    </Pressable>
  );
});

const CampaignCard = ({ c, onCreate }: { c: MerchantCampaign; onCreate: () => void }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const description = pickLang(lang, c.descriptionAr, c.descriptionEn);
  const instructions = pickLang(lang, c.instructionsAr, c.instructionsEn);
  return (
    <View style={styles.card} testID="campaign-card">
      {c.bannerImageUrl ? <Image source={{ uri: c.bannerImageUrl }} style={styles.banner} resizeMode="cover" /> : null}
      <View style={styles.rowTop}>
        <Text variant="bodyStrong" color={palette.text} style={styles.flex}>
          {pickLang(lang, c.titleAr, c.titleEn)}
        </Text>
        {c.offerKind === 'FLASH' ? <StatusBadge size="sm" tone="warning" icon={Zap} label={t('offers.flash')} /> : null}
      </View>
      {description ? (
        <Text variant="body" color={palette.textSecondary}>
          {description}
        </Text>
      ) : null}
      <Text variant="caption" color={palette.textMuted}>
        {t('offers.campaign.window')}: {fmtDateTime(c.startsAt, lang)} → {fmtDateTime(c.endsAt, lang)}
      </Text>
      <Text variant="caption" color={palette.textMuted}>
        {t('offers.campaign.deadline')}: {fmtDateTime(c.participationDeadline, lang)}
      </Text>
      <Text variant="caption" color={palette.text}>
        {t('offers.campaign.discount_range', { min: c.minDiscountPct, max: c.maxDiscountPct })}
        {c.maxProductsPerVendor !== null ? ` · ${t('offers.product_limit', { n: c.maxProductsPerVendor })}` : ''}
      </Text>
      {instructions ? (
        <Text variant="caption" color={palette.textSecondary} style={styles.instructions}>
          {instructions}
        </Text>
      ) : null}
      {c.submissionBlock ? (
        <Text variant="caption" color={palette.warning}>
          {t(`offers.errors.${c.submissionBlock}`)}
        </Text>
      ) : null}
      <Button label={t('offers.create_offer')} icon={Plus} size="md" disabled={!!c.submissionBlock} onPress={onCreate} />
    </View>
  );
};

// The store's offers and the campaigns it can join (route param tab: 'campaigns' to open those)
const OffersScreen = ({ navigation, route }: any) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'offers' | 'campaigns'>(route?.params?.tab === 'campaigns' ? 'campaigns' : 'offers');
  const [filter, setFilter] = useState('ALL');
  const campaigns = useQuery({ queryKey: offerKeys.campaigns(), queryFn: () => merchantMarketing.listCampaigns() });
  const statuses = FILTERS.find(f => f.key === filter)?.statuses;
  const offers = useQuery({
    queryKey: offerKeys.offers(filter),
    queryFn: () => merchantMarketing.listOffers({ status: statuses, limit: 100 }),
    enabled: tab === 'offers',
  });

  const active = tab === 'offers' ? offers : campaigns;
  const refresh = () => active.refetch();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <CustomHeader title={t('offers.title')} showBack />
      <View style={styles.bar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label={t('offers.tabs.offers')} icon={BadgePercent} selected={tab === 'offers'} onPress={() => setTab('offers')} />
          <Chip label={t('offers.tabs.campaigns')} icon={Megaphone} count={campaigns.data?.length || undefined} selected={tab === 'campaigns'} onPress={() => setTab('campaigns')} />
        </ScrollView>
        {tab === 'offers' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FILTERS.map(f => (
              <Chip key={f.key} label={f.key === 'ALL' ? t('offers.filter_all') : t(`offers.status.${f.key}`)} selected={filter === f.key} onPress={() => setFilter(f.key)} />
            ))}
          </ScrollView>
        ) : null}
      </View>

      {active.isLoading ? (
        <LoadingState />
      ) : active.error && !active.data ? (
        <QueryError error={active.error} onRetry={refresh} retrying={active.isRefetching} />
      ) : tab === 'offers' ? (
        <FlatList
          data={offers.data?.items ?? []}
          keyExtractor={o => o.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={offers.isRefetching} onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} />}
          renderItem={({ item }) => <OfferRow o={item} onPress={() => navigation.navigate('OfferDetail', { id: item.id })} />}
          ListEmptyComponent={
            <EmptyState icon={BadgePercent} title={t('offers.empty')} message={t('offers.subtitle')} actionLabel={t('offers.see_campaigns')} onAction={() => setTab('campaigns')} />
          }
        />
      ) : (
        <FlatList
          data={campaigns.data ?? []}
          keyExtractor={c => c.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={campaigns.isRefetching} onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} />}
          renderItem={({ item }) => <CampaignCard c={item} onCreate={() => navigation.navigate('OfferForm', { campaignId: item.id })} />}
          ListEmptyComponent={<EmptyState icon={Megaphone} title={t('offers.no_campaigns')} />}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.background },
  bar: { backgroundColor: palette.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
  chips: { paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm },
  list: { padding: space.lg, gap: space.md, flexGrow: 1 },
  card: { gap: space.xs, padding: space.md, borderRadius: radii.lg, backgroundColor: palette.surface, ...elevation.card },
  pressed: { opacity: 0.85 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  banner: { width: '100%', aspectRatio: 16 / 9, borderRadius: radii.md, backgroundColor: palette.surfaceMuted },
  instructions: { padding: space.sm, borderRadius: radii.md, backgroundColor: palette.surfaceMuted },
});

export default OffersScreen;
