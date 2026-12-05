import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Card, Icon } from '@/components';
import { formatTime } from '@/features/ai/status';
import { useTheme } from '@/theme';
import { usePoolEngine, usePoolState } from './PoolContext';

/** Takvim ekranında görsel üretiminin durumu ve tek düğmeyle başlatma/duraklatma. */
export function ProductionCard() {
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const s = usePoolState();

  const shell = (opts: { title: string; detail?: string; caption?: string; tone?: 'default' | 'warning'; progress?: number; actions: React.ReactNode }) => (
    <Card style={{ gap: t.spacing.md, backgroundColor: opts.tone === 'warning' ? t.colors.warningSoft : t.colors.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md }}>
        <Icon name="sparkle" size={22} color={opts.tone === 'warning' ? t.colors.warning : t.colors.primary} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong">{opts.title}</AppText>
          {opts.detail ? (
            <AppText variant="caption" color="textSecondary">
              {opts.detail}
            </AppText>
          ) : null}
        </View>
      </View>
      {opts.progress !== undefined ? (
        <View style={{ height: 6, borderRadius: 3, backgroundColor: t.colors.surfaceMuted, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round(Math.min(1, Math.max(0.03, opts.progress)) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: t.colors.primary }} />
        </View>
      ) : null}
      {opts.caption ? (
        <AppText variant="caption" color="textSecondary">
          {opts.caption}
        </AppText>
      ) : null}
      <View style={{ flexDirection: 'row', gap: t.spacing.md }}>{opts.actions}</View>
    </Card>
  );

  const pause = <Button title="Duraklat" variant="secondary" size="small" onPress={() => engine.pause()} />;

  if (s.auto && s.phase === 'running') {
    return shell({
      title: 'Görsel üretimi sürüyor',
      detail: `${Math.min(s.done + 1, s.total)} / ${s.total} gün`,
      progress: s.total > 0 ? s.done / s.total : 0,
      caption: 'Uygulama açık kaldıkça devam eder.',
      actions: pause,
    });
  }
  if (s.auto && s.phase === 'quota') {
    return shell({
      title: 'Bugünkü görsel kotası doldu',
      detail: s.resumeAt ? `Kota yenilenince kendiliğinden devam eder · ${formatTime(s.resumeAt)}` : 'Kota yenilenince kendiliğinden devam eder.',
      caption: `${s.remaining} gün sırada. Stok fotoğraf siteleri de sıradaysa onlar da kullanılır.`,
      tone: 'warning',
      actions: pause,
    });
  }
  if (s.auto && s.phase === 'no-keys') {
    return shell({
      title: s.message?.includes('denetlen') ? 'Görsel denetimi ayarlanmamış' : 'Görsel hizmeti ayarlanmamış',
      detail: s.message ?? 'Görsel üretmek için en az bir yapay zekâ ya da stok fotoğraf anahtarı girin.',
      tone: 'warning',
      actions: (
        <>
          <Button title="Ayarlara git" size="small" onPress={() => router.push({ pathname: '/ayarlar/[section]', params: { section: 'yapay-zeka' } })} />
          <Button title="Yeniden dene" variant="secondary" size="small" onPress={() => engine.start()} />
        </>
      ),
    });
  }
  if (s.auto && s.phase === 'error') {
    return shell({
      title: 'Üretim bekliyor',
      detail: s.message ?? 'Bir sorun oluştu.',
      tone: 'warning',
      actions: (
        <>
          <Button title="Şimdi dene" size="small" onPress={() => engine.start()} />
          {pause}
        </>
      ),
    });
  }
  if (s.remaining > 0) {
    return shell({
      title: s.auto ? 'Görseller hazırlanacak' : 'Görselleri hazırla',
      detail: `Önümüzdeki 30 günde ${s.remaining} gün için konuyla uyumu denetlenmiş en fazla 3'er görsel.`,
      actions: <Button title={s.phase === 'paused' ? 'Devam et' : 'Görselleri hazırla'} icon="sparkle" onPress={() => engine.start()} />,
    });
  }
  return null;
}
