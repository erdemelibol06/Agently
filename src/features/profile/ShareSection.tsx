import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, SegmentedControl, SwitchRow } from '@/components';
import { getMetaConfig, getShareDefaults, saveShareDefaults } from '@/features/social/metaService';
import { getVideoStyle, saveVideoStyle } from '@/features/video/videoService';
import { FB_STORY_MAX_DELAY_HOURS, IG_TAG_LIMIT_OPTIONS, type ShareDefaults } from '@/lib/social/meta';
import { TRANSITION_LABELS, type VideoStyle, type VideoTransition } from '@/lib/video';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

/** Paylaşım tercihleri: hikâye, Instagram hashtag sınırı ve uygulamada üretilen videoların kurgusu. */
export function ShareSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [share, setShare] = useState<ShareDefaults | null>(null);
  const [style, setStyle] = useState<VideoStyle | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    (async () => {
      setShare(await getShareDefaults(db));
      setStyle(await getVideoStyle(db));
      setConnected(!!(await getMetaConfig(db)));
    })();
  }, [db]);

  if (!share || !style) return null;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Paylaşım tercihleri"
      subtitle="Onayladığınız içerik nasıl paylaşılsın? Bunları sonradan Ayarlar'dan değiştirebilirsiniz."
      onSubmit={async () => {
        await saveShareDefaults(db, share);
        await saveVideoStyle(db, style);
        return true;
      }}
    >
      <View style={{ gap: t.spacing.sm }}>
        <AppText variant="overline" color="textSecondary">
          Hikâye
        </AppText>
        <Card padded={false} style={{ overflow: 'hidden' }}>
          <SwitchRow
            title="Instagram hikâyesinde de paylaş"
            subtitle="Her gönderinin 9:16 hikâye görseli gönderiyle birlikte Instagram hikâyesinde de yayınlanır."
            value={share.igStory}
            onValueChange={(v) => setShare({ ...share, igStory: v })}
          />
          <SwitchRow
            title="Facebook hikâyesinde de paylaş"
            subtitle={`Facebook hikâyeyi planlamaya izin vermez: gönderi yayınlandıktan sonra uygulama açıldığında (en geç ${FB_STORY_MAX_DELAY_HOURS} saat içinde) paylaşılır.`}
            value={share.fbStory}
            onValueChange={(v) => setShare({ ...share, fbStory: v })}
            last
          />
        </Card>
        <AppText variant="caption" color="textSecondary">
          Videolar hikâyede paylaşılmaz.
        </AppText>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <AppText variant="overline" color="textSecondary">
          Instagram hashtag sınırı
        </AppText>
        <SegmentedControl
          options={IG_TAG_LIMIT_OPTIONS.map((n) => ({ value: String(n), label: `En fazla ${n}` }))}
          value={String(share.igMaxTags)}
          onChange={(v) => setShare({ ...share, igMaxTags: Number(v) })}
          accessibilityLabel="Instagram hashtag sınırı"
        />
        <AppText variant="caption" color="textSecondary">
          Instagram gönderi başına hashtag sayısını 5'e indirdiğini duyurdu. Sınırı aşan içerikte paylaşmadan önce uyarılırsınız.
        </AppText>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <AppText variant="overline" color="textSecondary">
          Video kurgusu
        </AppText>
        <SegmentedControl
          options={(Object.keys(TRANSITION_LABELS) as VideoTransition[]).map((k) => ({ value: k, label: TRANSITION_LABELS[k] }))}
          value={style.transition}
          onChange={(v) => setStyle({ ...style, transition: v })}
          accessibilityLabel="Sahne geçişi"
        />
        <Card padded={false} style={{ overflow: 'hidden' }}>
          <SwitchRow title="Marka rengi" subtitle="Yazının üstünde vurgu çizgisi ve ilerleme çubuğu marka renginizle" value={style.brandColor} onValueChange={(v) => setStyle({ ...style, brandColor: v })} />
          <SwitchRow title="Logo" subtitle="Sağ üst köşede küçük logo" value={style.logo} onValueChange={(v) => setStyle({ ...style, logo: v })} />
          <SwitchRow title="İlerleme çubuğu" subtitle="Üstte sahne sahne dolan çizgiler" value={style.progress} onValueChange={(v) => setStyle({ ...style, progress: v })} last />
        </Card>
        <AppText variant="caption" color="textSecondary">
          Uygulamada ücretsiz üretilen videolarda (Video hazırla ve Havuz'daki "Animasyon yap") kullanılır. Ücretli video modellerinde her zaman önce tahmini ücret sorulur.
        </AppText>
      </View>

      {!connected ? (
        <AppText variant="caption" color="textSecondary">
          Facebook ve Instagram hesaplarınızı kurulumdan sonra Takvim'deki Başlangıç kartından ya da Ayarlar &gt; Sosyal medya hesapları bölümünden bağlayabilirsiniz; bu tercihler bağlandığınızda uygulanır.
        </AppText>
      ) : null}
    </SectionScaffold>
  );
}
