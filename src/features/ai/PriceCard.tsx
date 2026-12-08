import React from 'react';
import { Linking, View } from 'react-native';
import { AppText, Button, Card } from '@/components';
import { checkedText, costOf, formatUsd, perImageText } from '@/lib/ai/pricing';
import type { ProviderConfig, ProviderPricing } from '@/lib/ai/types';
import { formatTry } from '@/lib/fx';
import { useTheme } from '@/theme';
import { useUsdTry } from './fx';

interface Props {
  provider: ProviderConfig;
  /** Bugün bu hizmetle üretilen görsel sayısı. */
  usedToday: number;
  dailyLimit: number | null;
  /** Kullanıcı "Model adı" alanına farklı bir model yazdıysa fiyat geçerli olmayabilir. */
  customModel: string | null;
}

/** Görsel başına TL metni: "₺1,69" ya da aralıkta "₺1,65–3,30 (genelde ₺2,47)". */
export function perImageTry(p: ProviderPricing, rate: number): string {
  const tl = (n: number) => formatTry(n * rate);
  if (p.min !== undefined && p.max !== undefined) return `${tl(p.min)}–${tl(p.max).slice(1)} (genelde ${tl(p.perImage)})`;
  if (p.min !== undefined && p.min < p.perImage) return `${tl(p.min)}–${tl(p.perImage).slice(1)}`;
  return tl(p.perImage);
}

/** Ücretli görsel hizmetlerinde gerçek maliyet: görsel başına, günlük üst sınır ve bugünkü harcama (TL ve dolar). */

function Row({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.md }}>
      <AppText variant="callout" color="textSecondary" style={{ flexShrink: 1 }}>
        {label}
      </AppText>
      <AppText variant="callout" style={{ fontFamily: t.fonts.semibold }}>
        {value}
      </AppText>
    </View>
  );
}

export function PriceCard({ provider, usedToday, dailyLimit, customModel }: Props) {
  const t = useTheme();
  const fx = useUsdTry();
  const p = provider.pricing;
  if (!p) return null;
  const defaultModel = provider.models[0]?.id;
  const otherModel = !!customModel && customModel !== defaultModel;
  const money = (usd: number) => (fx ? `${formatTry(usd * fx.rate)} (${formatUsd(usd)})` : formatUsd(usd));


  return (
    <Card style={{ gap: t.spacing.md }}>
      <View style={{ gap: 2 }}>
        <AppText variant="label" color="textSecondary">
          Gerçek maliyet
        </AppText>
        <AppText variant="title">{fx ? perImageTry(p, fx.rate) : perImageText(p)}</AppText>
        <AppText variant="caption" color="textSecondary">
          görsel başına{fx ? ` · ${perImageText(p)}` : ''} · {defaultModel} · {p.setting}
        </AppText>
      </View>

      <View style={{ gap: t.spacing.xs }}>
        <Row label="10 görsel" value={money(costOf(p, 10))} />
        {dailyLimit !== null ? <Row label={`Günlük üst sınır (${dailyLimit} görsel)`} value={`en fazla ${money(costOf(p, dailyLimit))}`} /> : null}
        <Row label={`Bugün (${usedToday} görsel)`} value={`≈ ${money(costOf(p, usedToday))}`} />
      </View>

      <AppText variant="caption" color="textSecondary">
        {fx
          ? `Kur: 1 $ = ${formatTry(fx.rate)} (${fx.source === 'TCMB' ? 'TCMB döviz satış' : fx.source}${fx.date ? `, ${fx.date}` : ''}). Bankanızın kart kuru ve vergiler nedeniyle ekstrede tutar biraz farklı olabilir.`
          : 'Güncel kur alınamadı; tutarlar ABD doları olarak gösteriliyor.'}{' '}
        Denetimde elenen görseller de ücretlendirilir.{p.note ? ` ${p.note}` : ''}
      </AppText>
      {otherModel ? (
        <AppText variant="caption" color="warning">
          Model adına "{customModel}" yazdınız; bu fiyat önerilen model içindir, farklı modelde değişebilir.
        </AppText>
      ) : null}
      <AppText variant="caption" color="textSecondary">
        Dolar fiyatı {checkedText(p)} itibarıyla sağlayıcının fiyat sayfasına göre hesaplandı; sağlayıcı fiyatı değiştirebilir.
      </AppText>
      <Button title="Güncel fiyat sayfasını aç" variant="ghost" size="small" icon="external" onPress={() => Linking.openURL(p.url)} />
    </Card>
  );
}
