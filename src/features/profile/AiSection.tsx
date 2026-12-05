import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, IconButton, SwitchRow } from '@/components';
import { SETTINGS, setSetting } from '@/db/repositories';
import { activeProvider, getSmartImageOrder, moveProvider, setProviderEnabled, setSmartImageOrder } from '@/features/ai/aiService';
import { visionCheckers } from '@/features/ai/vision';
import { CATEGORY_NOTE, statusBadge, usageLine, useAiState } from '@/features/ai/status';
import type { ModelKind } from '@/lib/ai/types';
import { formatUsd } from '@/lib/ai/pricing';
import { formatTry } from '@/lib/fx';
import { useUsdTry } from '@/features/ai/fx';
import { getImageStats, resetImageStats } from '@/db/aiRepository';
import { MIN_SAMPLES, passRate, TOPIC_GROUP_LABELS, type ImageStat, type TopicGroup } from '@/lib/ai/smartOrder';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

export function AiSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { state, reload } = useAiState();
  const [editing, setEditing] = useState(false);
  const [checker, setChecker] = useState<string | null | undefined>(undefined);
  const fx = useUsdTry();
  const [smart, setSmart] = useState(false);
  const [stats, setStats] = useState<ImageStat[]>([]);

  useEffect(() => {
    getSmartImageOrder(db).then(setSmart).catch(() => {});
    getImageStats(db).then(setStats).catch(() => {});
  }, [db, state]);

  useEffect(() => {
    visionCheckers(db)
      .then((l) => setChecker(l[0]?.providerName ?? null))
      .catch(() => setChecker(null));
  }, [db, state]);

  if (!state) return null;

  const move = async (kind: ModelKind, id: string, delta: -1 | 1) => {
    await moveProvider(db, kind, id, delta);
    reload();
  };

  /** Sırada üstte duran ama kapalı olan (anahtarı girilmiş) hizmetler: sıralama beklendiği gibi işlemez. */
  const skippedAbove = (kind: ModelKind) => {
    const out: string[] = [];
    for (const id of state.prefs.order[kind]) {
      const s = state.providers[id];
      // Anahtarı isteğe bağlı deneysel hizmetler (Pollinations) bilerek kapalı tutulur; uyarıya girmez.
      if (!s || !s.configured || (s.provider.experimental && !s.enabled)) continue;
      if (s.enabled) break;
      out.push(id);
    }
    return out;
  };

  const renderList = (kind: ModelKind, title: string, hint: string) => {
    const ids = state.prefs.order[kind];
    const first = activeProvider(state, kind);
    const skipped = skippedAbove(kind);
    return (
      <View style={{ gap: t.spacing.sm }}>
        <View style={{ paddingHorizontal: t.spacing.xs, gap: 2 }}>
          <AppText variant="overline" color="textSecondary">
            {title}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {hint}
          </AppText>
        </View>
        {skipped.length > 0 ? (
          <Card style={{ gap: t.spacing.sm, backgroundColor: t.colors.warningSoft }}>
            <AppText variant="caption" color="text">
              {skipped.map((id) => state.providers[id].provider.name).join(', ')} sırada üstte ama kapalı; bu yüzden atlanıyor. Kullanmak için açın (istediğinizde yeniden kapatabilirsiniz).
            </AppText>
            <Button
              title={skipped.length === 1 ? 'Şimdi aç' : 'Hepsini aç'}
              size="small"
              onPress={async () => {
                for (const id of skipped) await setProviderEnabled(db, id, true);
                reload();
              }}
            />
          </Card>
        ) : null}
        {typeof first === 'object' ? (
          <AppText variant="caption" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Şu an ilk kullanılacak: {first.status.provider.name}
          </AppText>
        ) : null}
        <Card padded={false} style={{ overflow: 'hidden' }}>
          {ids.map((id, i) => {
            const s = state.providers[id];
            if (!s) return null;
            const badge = statusBadge(s, kind);
            return (
              <Pressable
                key={id}
                disabled={editing}
                onPress={() => router.push({ pathname: '/ai/[provider]', params: { provider: id } })}
                accessibilityRole="button"
                accessibilityLabel={`${i + 1}. ${s.provider.name}, ${badge.label}`}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: t.spacing.md,
                  paddingHorizontal: t.spacing.lg,
                  paddingVertical: t.spacing.md,
                  minHeight: 64,
                  backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
                  borderBottomWidth: i === ids.length - 1 ? 0 : StyleSheet.hairlineWidth,
                  borderBottomColor: t.colors.border,
                  opacity: s.enabled ? 1 : 0.6,
                })}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    backgroundColor: t.colors.surfaceMuted,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AppText variant="label" color="textSecondary">
                    {i + 1}
                  </AppText>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.xs }}>
                    <AppText variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>
                      {s.provider.name}
                    </AppText>
                    {s.provider.paid ? (
                      <Badge
                        label={s.provider.pricing ? `Ücretli · ${fx ? formatTry(s.provider.pricing.perImage * fx.rate) : formatUsd(s.provider.pricing.perImage)}` : 'Ücretli'}
                        tone="warning"
                      />
                    ) : null}
                  </View>
                  <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                    {CATEGORY_NOTE[s.provider.category]}
                    {s.configured && s.enabled ? ` · ${usageLine(s, kind)}` : ''}
                  </AppText>
                </View>
                {editing ? (
                  <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>
                    <IconButton icon="chevronUp" label={`${s.provider.name} yukarı`} size={36} onPress={() => move(kind, id, -1)} />
                    <IconButton icon="chevronDown" label={`${s.provider.name} aşağı`} size={36} onPress={() => move(kind, id, 1)} />
                  </View>
                ) : (
                  <>
                    <Badge label={badge.label} tone={badge.tone} />
                    <Icon name="chevronRight" size={16} color={t.colors.textTertiary} strokeWidth={2} />
                  </>
                )}
              </Pressable>
            );
          })}
        </Card>
      </View>
    );
  };

  return (
    <SectionScaffold
      chrome={chrome}
      title="Yapay zekâ ve görseller"
      subtitle="Ücretsiz hizmetler sırayla kullanılır, kotası dolan atlanır. Ücretli modeller yalnızca siz açarsanız devreye girer."
      submitLabel={chrome.mode === 'settings' ? 'Tamam' : undefined}
      onSubmit={async () => {
        await setSetting(db, SETTINGS.aiUseFreeModels, 'true');
        return true;
      }}
    >
      <Card style={{ flexDirection: 'row', gap: t.spacing.md }}>
        <Icon name="key" size={22} color={t.colors.primary} />
        <View style={{ flex: 1, gap: t.spacing.xs }}>
          <AppText variant="bodyStrong">Her hizmet için ücretsiz anahtar</AppText>
          <AppText variant="caption" color="textSecondary">
            Bir satıra dokunun; anahtarın nasıl alınacağı adım adım anlatılır. Hepsini şimdi girmek zorunda değilsiniz, en az birer
            metin ve görsel hizmeti yeterlidir.
          </AppText>
        </View>
      </Card>

      {checker !== undefined ? (
        <Card style={{ flexDirection: 'row', gap: t.spacing.md, backgroundColor: checker ? t.colors.successSoft : t.colors.warningSoft }}>
          <Icon name={checker ? 'check' : 'info'} size={20} color={checker ? t.colors.success : t.colors.warning} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="bodyStrong">Görsel denetimi</AppText>
            <AppText variant="caption" color="text">
              {checker
                ? `Her görsel Havuz'a girmeden önce ${checker} ile konuya uygunluğu denetlenir; ilgisiz, yazılı ya da bozuk görseller elenir. Uygun görsel bulunamazsa o gün görselsiz bırakılır.`
                : 'Görseller konuyla uyumu denetlenmeden Havuz\'a alınmaz. Denetim için Google Gemini anahtarı girin (ücretsiz). Anahtar girilene kadar görsel üretilmez.'}
            </AppText>
          </View>
        </Card>
      ) : null}

      {renderList(
        'image',
        'Görsel sırası',
        'Önce yapay zekâ görselleri, sonra stok fotoğraflar denenir. Ücretli bir modeli açıp "Sırayı düzenle" ile en üste alırsanız ilk o denenir.',
      )}
      <Card padded={false}>
        <SwitchRow
          title="Konuya göre en iyi modeli seç"
          subtitle={
            smart
              ? 'Açık: denetimden en sık geçen model, o konu türünde (sözlük, ürün, özel gün) önce denenir. Yeterli geçmişi olmayanlar sizin sıranızda kalır.'
              : 'Kapalı: görseller yukarıdaki sıranızla üretilir.'
          }
          value={smart}
          onValueChange={async (v) => {
            await setSmartImageOrder(db, v);
            setSmart(v);
          }}
          last
        />
      </Card>
      {stats.some((s) => s.accepted + s.rejected > 0) ? (
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="bodyStrong">Denetimden geçme oranı</AppText>
          <AppText variant="caption" color="textSecondary">
            Akıllı seçim bu oranlara göre yapılır. Bir model, bir konu türünde en az {MIN_SAMPLES} görsel denetlenince sıralamaya katılır.
          </AppText>
          {(['urun', 'sozluk', 'gun'] as TopicGroup[]).map((g) => {
            const rows = stats
              .filter((s) => s.group === g && s.accepted + s.rejected > 0)
              .sort((a, b) => passRate(b) - passRate(a));
            if (rows.length === 0) return null;
            return (
              <View key={g} style={{ gap: 2 }}>
                <AppText variant="label">{TOPIC_GROUP_LABELS[g]}</AppText>
                {rows.map((s) => {
                  const n = s.accepted + s.rejected;
                  return (
                    <AppText key={s.providerId} variant="caption" color="textSecondary">
                      {state.providers[s.providerId]?.provider.name ?? s.providerId}: {s.accepted}/{n} geçti (%{Math.round((s.accepted / n) * 100)})
                      {n < MIN_SAMPLES ? ' · henüz az örnek' : ''}
                    </AppText>
                  );
                })}
              </View>
            );
          })}
          <Button
            title="Oranları sıfırla"
            variant="ghost"
            size="small"
            onPress={async () => {
              await resetImageStats(db);
              setStats([]);
            }}
          />
        </Card>
      ) : null}

      {renderList('text', 'Metin sırası', 'Paylaşım metinleri ve görsel tarifleri için.')}

      <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
        <Button
          title={editing ? 'Sıralama bitti' : 'Sırayı düzenle'}
          variant="secondary"
          flex
          onPress={() => setEditing((e) => !e)}
        />
        <Button title="Deneme ekranı" variant="secondary" icon="sparkle" flex onPress={() => router.push('/ai/deneme')} />
      </View>
    </SectionScaffold>
  );
}
