import React from 'react';
import { View, StyleSheet, ScrollView, Image, Alert, RefreshControl } from 'react-native';
import { AppText as Text, Button, StatusBadge, LoadingState, palette, radii, space } from '@city-market/mobile-ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { ImageOff, Pause, Pencil, Play, Send, Undo2 } from 'lucide-react-native';
import { OfferStatus, isMarketingConflict, offerMerchantActions } from '@city-market/shared';
import CustomHeader from '../components/common/CustomHeader';
import QueryError from '../components/common/QueryError';
import { merchantMarketing } from '../services/api/marketingService';
import { OFFER_TONE, fmtDateTime, money, offerErrorKey, offerKeys, pickLang } from '../features/offers/offerBits';

type Action = 'submit' | 'withdraw' | 'pause' | 'resume';

const OfferDetailScreen = ({ navigation, route }: any) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const queryClient = useQueryClient();
  const id: string = route.params.id;
  const { data: o, isLoading, error, refetch, isRefetching } = useQuery({ queryKey: offerKeys.offer(id), queryFn: () => merchantMarketing.getOffer(id) });

  const act = useMutation({
    mutationFn: (action: Action) => merchantMarketing.offerAction(id, action, o!.revision),
    onSuccess: (updated, action) => {
      queryClient.setQueryData(offerKeys.offer(id), updated);
      queryClient.invalidateQueries({ queryKey: offerKeys.root });
      Toast.show({ type: 'success', text1: t(`offers.done.${action}`) });
    },
    onError: err => {
      if (isMarketingConflict(err)) queryClient.invalidateQueries({ queryKey: offerKeys.offer(id) });
      Toast.show({ type: 'error', text1: t(isMarketingConflict(err) ? 'offers.errors.revision_conflict' : offerErrorKey(err), { defaultValue: t('offers.errors.generic') }) });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !o) return <QueryError error={error} onRetry={refetch} retrying={isRefetching} />;

  const can = offerMerchantActions(o);
  const confirmWithdraw = () =>
    Alert.alert(t('offers.withdraw'), t('offers.confirm_withdraw'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('offers.withdraw'), style: 'destructive', onPress: () => act.mutate('withdraw') },
    ]);
  const title = pickLang(lang, o.titleAr, o.titleEn) || pickLang(lang, o.campaign?.titleAr, o.campaign?.titleEn);
  const description = pickLang(lang, o.descriptionAr, o.descriptionEn);
  const busy = act.isPending;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <CustomHeader title={t('offers.detail_title')} showBack />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={palette.primary} colors={[palette.primary]} />}
      >
        <View style={styles.head}>
          {o.imageUrl ? (
            <Image source={{ uri: o.imageUrl }} style={styles.image} />
          ) : (
            <View style={[styles.image, styles.noImage]}>
              <ImageOff size={24} color={palette.textMuted} />
            </View>
          )}
          <View style={styles.headText}>
            <Text variant="title" color={palette.text}>
              {title}
            </Text>
            <StatusBadge tone={OFFER_TONE[o.displayStatus]} label={t(`offers.status.${o.displayStatus}`)} style={styles.badge} />
          </View>
        </View>
        <Text variant="body" color={palette.textSecondary}>
          {t(`offers.status_help.${o.displayStatus}`)}
        </Text>

        {o.status === OfferStatus.PAUSED && o.pauseReason ? (
          <View style={[styles.note, styles.noteWarning]}>
            <Text variant="body" color={palette.text}>
              {t(`offers.pause_reason.${o.pauseReason}`)}
            </Text>
          </View>
        ) : null}
        {o.reviewNote && (o.status === OfferStatus.REJECTED || o.status === OfferStatus.DRAFT || o.status === OfferStatus.PAUSED) ? (
          <View style={[styles.note, styles.noteError]}>
            <Text variant="label" color={palette.error}>
              {t('offers.review_note')}
            </Text>
            <Text variant="body" color={palette.text}>
              {o.reviewNote}
            </Text>
          </View>
        ) : null}

        <View style={styles.card}>
          {[
            [t('offers.campaign.name'), pickLang(lang, o.campaign?.titleAr, o.campaign?.titleEn) || '—'],
            [t('offers.campaign.window'), `${fmtDateTime(o.startsAt, lang)} → ${fmtDateTime(o.endsAt, lang)}`],
            [t('offers.submitted_at'), fmtDateTime(o.submittedAt, lang)],
            ...(description ? [[t('offers.fields.description'), description]] : []),
          ].map(([label, value]) => (
            <View key={label} style={styles.kv}>
              <Text variant="caption" color={palette.textMuted}>
                {label}
              </Text>
              <Text variant="body" color={palette.text}>
                {value}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text variant="label" color={palette.text}>
            {t('offers.products')}
          </Text>
          {o.items.map(i => (
            <View key={i.id} style={styles.item}>
              <Text variant="body" color={palette.text} style={styles.flex} numberOfLines={2}>
                {i.productName}
              </Text>
              <View style={styles.prices}>
                <Text variant="caption" color={palette.textMuted} style={styles.strike}>
                  {money(i.referencePrice, lang)}
                </Text>
                <Text variant="bodyStrong" color={palette.text}>
                  {money(i.salePrice, lang)}
                  {i.measurementType === 'WEIGHT' ? ` ${t('offers.per_kg')}` : ''}
                </Text>
                <Text variant="caption" color={palette.success}>
                  −{i.discountPct}%
                </Text>
              </View>
            </View>
          ))}
        </View>

        {o.history.length > 0 ? (
          <View style={styles.card}>
            <Text variant="label" color={palette.text}>
              {t('offers.history')}
            </Text>
            {o.history.map((h, idx) => (
              <View key={`${h.revision}-${idx}`} style={styles.historyRow}>
                <Text variant="bodyStrong" color={palette.text}>
                  {t(`offers.action.${h.action}`, { defaultValue: h.action })}
                </Text>
                <Text variant="caption" color={palette.textMuted}>
                  {fmtDateTime(h.createdAt, lang)}
                </Text>
                {h.note ? (
                  <Text variant="caption" color={palette.textSecondary}>
                    {h.note}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {can.submit ? <Button label={t('offers.submit_for_review')} icon={Send} size="lg" fullWidth loading={busy && act.variables === 'submit'} disabled={busy} onPress={() => act.mutate('submit')} /> : null}
        {can.edit ? (
          <Button
            label={t(can.needsResubmit || o.status === OfferStatus.REJECTED ? 'offers.edit_and_resubmit' : 'offers.edit')}
            icon={Pencil}
            variant={can.submit ? 'outline' : 'primary'}
            size="lg"
            fullWidth
            disabled={busy}
            onPress={() => navigation.navigate('OfferForm', { campaignId: o.campaignId, offerId: o.id })}
          />
        ) : null}
        {can.pause ? <Button label={t('offers.pause')} icon={Pause} variant="outline" fullWidth loading={busy && act.variables === 'pause'} disabled={busy} onPress={() => act.mutate('pause')} /> : null}
        {can.resume ? <Button label={t('offers.resume')} icon={Play} variant="outline" fullWidth loading={busy && act.variables === 'resume'} disabled={busy} onPress={() => act.mutate('resume')} /> : null}
        {can.withdraw ? <Button label={t('offers.withdraw')} icon={Undo2} variant="dangerOutline" fullWidth loading={busy && act.variables === 'withdraw'} disabled={busy} onPress={confirmWithdraw} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.background },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.huge },
  flex: { flex: 1 },
  head: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  headText: { flex: 1, gap: space.sm },
  image: { width: 88, height: 88, borderRadius: radii.md, backgroundColor: palette.surface },
  noImage: { alignItems: 'center', justifyContent: 'center' },
  badge: { alignSelf: 'flex-start' },
  note: { gap: space.xs, padding: space.md, borderRadius: radii.md },
  noteWarning: { backgroundColor: palette.warningSoft },
  noteError: { backgroundColor: palette.errorSoft },
  card: { gap: space.md, padding: space.md, borderRadius: radii.lg, backgroundColor: palette.surface },
  kv: { gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  prices: { alignItems: 'flex-end' },
  strike: { textDecorationLine: 'line-through' },
  historyRow: { gap: 2, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
});

export default OfferDetailScreen;
