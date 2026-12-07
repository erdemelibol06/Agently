import React, { useState } from 'react';
import { View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, SegmentedControl, TextField } from '@/components';
import { setSpendLimit } from '@/features/ai/spendLimit';
import { findProvider } from '@/features/ai/aiService';
import { useUsdTry } from '@/features/ai/fx';
import { formatUsd } from '@/lib/ai/pricing';
import { monthOf, parseLimit, priceInfo, SPEND_KIND_LABELS, summarizeSpend, type LimitState, type SpendRow } from '@/lib/ai/spend';
import { MONTH_NAMES } from '@/lib/calendar/month';
import { formatTry } from '@/lib/fx';
import { useTheme } from '@/theme';
import { Panel } from './Panel';

const fmt = (n: number) => n.toLocaleString('tr-TR');
const VISIBLE = 5;

/** Yapay zekâ kullanımı: hangi modelle kaç istek yapıldı, ücretlilerde tahmini tutar. */
export function SpendPanel({
  rows,
  limit,
  onLimitChange,
  open,
  onToggle,
}: {
  rows: SpendRow[];
  limit: LimitState | null;
  onLimitChange: () => void;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTheme();
  const db = useSQLiteContext();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const saveLimit = async (value: number | null) => {
    await setSpendLimit(db, value);
    setEditing(false);
    onLimitChange();
  };
  const fx = useUsdTry();
  const [range, setRange] = useState<'month' | 'all'>('month');
  const [all, setAll] = useState(false);
  const now = new Date();
  const month = monthOf(now);
  const s = summarizeSpend(rows, range === 'month' ? month : null);
  const monthly = range === 'month' ? s : summarizeSpend(rows, month);
  const money = (usd: number) => (fx ? `${formatTry(usd * fx.rate)} (${formatUsd(usd)})` : formatUsd(usd));
  const summary = `Bu ay ${fmt(monthly.requests)} istek · ${monthly.cost > 0 ? money(monthly.cost) : 'ücret yok'}${limit?.blocked ? ' · sınıra ulaşıldı' : ''}`;
  const tl = (n: number) => formatTry(n);
  const lines = all ? s.lines : s.lines.slice(0, VISIBLE);

  return (
    <Panel icon="wallet" title="Yapay zekâ kullanımı" summary={summary} open={open} onToggle={onToggle}>
      <SegmentedControl
        options={[
          { value: 'month', label: `${MONTH_NAMES[now.getMonth()]}` },
          { value: 'all', label: 'Tüm zamanlar' },
        ]}
        value={range}
        onChange={setRange}
        accessibilityLabel="Kullanım dönemi"
      />
      <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="title">{fmt(s.requests)}</AppText>
          <AppText variant="caption" color="textSecondary">
            başarılı istek{s.failed > 0 ? ` · ${fmt(s.failed)} başarısız` : ''}
          </AppText>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="title">{s.cost > 0 ? (fx ? formatTry(s.cost * fx.rate) : formatUsd(s.cost)) : '0'}</AppText>
          <AppText variant="caption" color="textSecondary">
            {s.cost > 0 ? `tahmini tutar${fx ? ` · ${formatUsd(s.cost)}` : ''}` : 'tahmini tutar · hepsi ücretsiz'}
          </AppText>
        </View>
      </View>

      {s.lines.length === 0 ? (
        <AppText variant="caption" color="textSecondary">
          {range === 'month' ? 'Bu ay henüz yapay zekâ kullanılmadı.' : 'Henüz kayıt yok.'}
        </AppText>
      ) : (
        <View>
          {lines.map((l, i) => {
            const p = findProvider(l.providerId);
            const price = priceInfo(p);
            return (
              <View
                key={`${l.providerId}-${l.modelId}-${l.kind}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, paddingVertical: t.spacing.sm + 2, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.colors.border }}
              >
                <View style={{ flex: 1, gap: 1 }}>
                  <AppText variant="label" numberOfLines={1}>
                    {p?.name ?? l.providerId}
                  </AppText>
                  <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                    {SPEND_KIND_LABELS[l.kind]} · {l.modelId}
                  </AppText>
                  <AppText variant="caption" color="textTertiary">
                    {fmt(l.ok)} istek{l.failed > 0 ? ` · ${fmt(l.failed)} başarısız` : ''}
                  </AppText>
                </View>
                <AppText variant="label" color={price === 'paid' && l.cost > 0 ? 'text' : 'textSecondary'}>
                  {price === 'paid' ? money(l.cost) : price === 'free' ? 'Ücretsiz' : 'Fiyat bilinmiyor'}
                </AppText>
              </View>
            );
          })}
          {s.lines.length > VISIBLE ? <Button title={all ? 'Daha az göster' : `Tümünü göster (${s.lines.length})`} variant="ghost" size="small" onPress={() => setAll(!all)} /> : null}
        </View>
      )}

      <View style={{ gap: t.spacing.sm, padding: t.spacing.md, borderRadius: t.radius.md, backgroundColor: limit?.blocked ? t.colors.warningSoft : t.colors.surfaceMuted }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="label">Aylık harcama sınırı</AppText>
            <AppText variant="caption" color={limit?.blocked ? 'warning' : 'textSecondary'}>
              {!limit
                ? 'Sınır yok. Ücretli modeller açıksa harcama sınırsız sürer.'
                : limit.reason === 'reached'
                  ? `${tl(limit.limitTry)} sınırına ulaşıldı; ücretli modeller ay sonuna kadar kullanılmıyor, ücretsizlerle devam ediliyor.`
                  : limit.reason === 'no-rate'
                    ? `${tl(limit.limitTry)} · Dolar kuru alınamadığı için tutar hesaplanamadı; ücretli modeller kur alınana kadar kullanılmıyor.`
                    : `${tl(limit.limitTry)} · bu ay ${tl(limit.usedTry ?? 0)} kullanıldı (%${Math.round((limit.ratio ?? 0) * 100)})`}
            </AppText>
          </View>
          {!editing ? (
            <Button
              title={limit ? 'Değiştir' : 'Sınır koy'}
              variant="secondary"
              size="small"
              onPress={() => {
                setDraft(limit ? String(limit.limitTry).replace('.', ',') : '');
                setEditing(true);
              }}
            />
          ) : null}
        </View>
        {limit && limit.ratio !== null ? (
          <View style={{ height: 6, borderRadius: 3, backgroundColor: t.colors.border, overflow: 'hidden' }}>
            <View style={{ width: `${Math.min(100, Math.max(2, limit.ratio * 100))}%`, height: 6, borderRadius: 3, backgroundColor: limit.ratio >= 0.8 ? t.colors.warning : t.colors.primary }} />
          </View>
        ) : null}
        {editing ? (
          <View style={{ gap: t.spacing.sm }}>
            <TextField label="Aylık sınır (TL)" value={draft} onChangeText={setDraft} keyboardType="decimal-pad" placeholder="ör. 500" hint="Ay içinde bu tutara ulaşılınca ücretli modeller durur." />
            <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
              <Button title="Kaydet" size="small" disabled={parseLimit(draft) === null} onPress={() => saveLimit(parseLimit(draft))} />
              {limit ? <Button title="Sınırı kaldır" variant="secondary" size="small" onPress={() => saveLimit(null)} /> : null}
              <Button title="Vazgeç" variant="ghost" size="small" onPress={() => setEditing(false)} />
            </View>
          </View>
        ) : null}
      </View>

      <AppText variant="caption" color="textTertiary">
        Ücretli görsel hizmetlerinde tutar, görsel başına liste fiyatından tahmindir; kesin tutar sağlayıcının faturasındadır. Başarısız istekler tutara eklenmez.
        {s.since ? ` Kayıtlar ${MONTH_NAMES[Number(s.since.slice(5, 7)) - 1]} ${s.since.slice(0, 4)} ayından beri tutuluyor.` : ''}
      </AppText>
    </Panel>
  );
}
