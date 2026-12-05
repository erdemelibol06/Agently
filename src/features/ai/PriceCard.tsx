import React from 'react';
import { Linking, View } from 'react-native';
import { AppText, Button, Card } from '@/components';
import { checkedText, costOf, formatUsd, perImageText } from '@/lib/ai/pricing';
import type { ProviderConfig } from '@/lib/ai/types';
import { useTheme } from '@/theme';

interface Props {
  provider: ProviderConfig;
  /** Bugün bu hizmetle üretilen görsel sayısı. */
  usedToday: number;
  dailyLimit: number | null;
  /** Kullanıcı "Model adı" alanına farklı bir model yazdıysa fiyat geçerli olmayabilir. */
  customModel: string | null;
}

/** Ücretli görsel hizmetlerinde gerçek maliyet: görsel başına, günlük üst sınır ve bugünkü harcama. */
export function PriceCard({ provider, usedToday, dailyLimit, customModel }: Props) {
  const t = useTheme();
  const p = provider.pricing;
  if (!p) return null;
  const defaultModel = provider.models[0]?.id;
  const otherModel = !!customModel && customModel !== defaultModel;

  const Row = ({ label, value }: { label: string; value: string }) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.md }}>
      <AppText variant="callout" color="textSecondary">
        {label}
      </AppText>
      <AppText variant="callout" style={{ fontFamily: t.fonts.semibold }}>
        {value}
      </AppText>
    </View>
  );

  return (
    <Card style={{ gap: t.spacing.md }}>
      <View style={{ gap: 2 }}>
        <AppText variant="label" color="textSecondary">
          Gerçek maliyet
        </AppText>
        <AppText variant="title">{perImageText(p)}</AppText>
        <AppText variant="caption" color="textSecondary">
          görsel başına · {defaultModel} · {p.setting}
        </AppText>
      </View>

      <View style={{ gap: t.spacing.xs }}>
        <Row label="10 görsel" value={formatUsd(costOf(p, 10))} />
        {dailyLimit !== null ? <Row label={`Günlük üst sınır (${dailyLimit} görsel)`} value={`en fazla ${formatUsd(costOf(p, dailyLimit))}`} /> : null}
        <Row label={`Bugün (${usedToday} görsel)`} value={`≈ ${formatUsd(costOf(p, usedToday))}`} />
      </View>

      <AppText variant="caption" color="textSecondary">
        Fiyatlar ABD doları; vergi ve kur farkı hariçtir. Denetimde elenen görseller de ücretlendirilir.
        {p.note ? ` ${p.note}` : ''}
      </AppText>
      {otherModel ? (
        <AppText variant="caption" color="warning">
          Model adına "{customModel}" yazdınız; bu fiyat önerilen model içindir, farklı modelde değişebilir.
        </AppText>
      ) : null}
      <AppText variant="caption" color="textSecondary">
        Fiyat {checkedText(p)} itibarıyla sağlayıcının fiyat sayfasına göre hesaplandı; sağlayıcı fiyatı değiştirebilir.
      </AppText>
      <Button title="Güncel fiyat sayfasını aç" variant="ghost" size="small" icon="external" onPress={() => Linking.openURL(p.url)} />
    </Card>
  );
}
