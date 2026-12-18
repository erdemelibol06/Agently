import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, DateField, Screen, SwitchRow } from '@/components';
import { getPosts, updatePost } from '@/db/contentRepository';
import { getAllPoolItems } from '@/db/poolRepository';
import { loadStoryPrefs, saveStoryPrefs } from '@/features/calendar/occurrences';
import { scheduleReminder } from '@/features/ready/postService';
import { serverMirrorsInstagram } from '@/features/sync/automationService';
import { todayIso } from '@/lib/calendar/engine';
import { fromLocalStamp, toLocalStamp } from '@/lib/schedule';
import { DEFAULT_STORY_PREFS, isStoryDay, STORY_DAYS, storyOccurrences, type WeeklyStoryPrefs } from '@/lib/weeklyStories';
import { useTheme } from '@/theme';

interface Summary {
  days: number;
  approved: number;
  ready: number;
  next: string | null;
}

const timeDate = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
};
const hhmmOf = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Haftalık hikâyeler: pazartesi "Mutlu haftalar", cuma "Hayırlı cumalar"; yalnızca hikâye olarak paylaşılır. */
export default function WeeklyStoriesScreen() {
  const t = useTheme();
  const db = useSQLiteContext();
  const router = useRouter();
  const [prefs, setPrefs] = useState<WeeklyStoryPrefs>(DEFAULT_STORY_PREFS);
  const [server, setServer] = useState(true);
  const [sum, setSum] = useState<Summary | null>(null);

  const load = useCallback(async () => {
    const p = await loadStoryPrefs(db);
    setPrefs(p);
    setServer(await serverMirrorsInstagram(db).catch(() => false));
    const occ = storyOccurrences({ ...p, enabled: true }, todayIso(), STORY_DAYS).filter((o) => (o.dayId.endsWith('pazartesi') ? p.monday : p.friday));
    const [posts, items] = await Promise.all([getPosts(db), getAllPoolItems(db)]);
    const key = (d: string, s: string) => `${d}@${s}`;
    const approved = new Set(posts.filter((x) => isStoryDay(x.dayId)).map((x) => key(x.dayId, x.occStart)));
    const withImages = new Set(items.filter((i) => isStoryDay(i.dayId)).map((i) => key(i.dayId, i.occStart)));
    const open = occ.filter((o) => !approved.has(key(o.dayId, o.start)));
    const firstReady = open.find((o) => withImages.has(key(o.dayId, o.start)));
    setSum({
      days: occ.length,
      approved: occ.filter((o) => approved.has(key(o.dayId, o.start))).length,
      ready: open.filter((o) => withImages.has(key(o.dayId, o.start))).length,
      next: firstReady ? key(firstReady.dayId, firstReady.start) : null,
    });
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => {});
    }, [load]),
  );

  const update = async (patch: Partial<WeeklyStoryPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    await saveStoryPrefs(db, next);
    // Saat değişince onaylanmış, henüz paylaşılmamış hikâyelerin saati de değişir.
    if (patch.time && patch.time !== prefs.time) {
      const now = Date.now();
      const [h, m] = patch.time.split(':').map(Number);
      for (const p of await getPosts(db)) {
        if (!isStoryDay(p.dayId) || p.status !== 'ready') continue;
        const at = fromLocalStamp(p.scheduledAt);
        const moved = new Date(at.getFullYear(), at.getMonth(), at.getDate(), h, m);
        if (moved.getTime() <= now + 10 * 60_000) continue;
        await updatePost(db, p.id, { scheduledAt: toLocalStamp(moved) });
        const fresh = { ...p, scheduledAt: toLocalStamp(moved) };
        await scheduleReminder(db, fresh).catch(() => {});
      }
    }
    await load().catch(() => {});
  };

  return (
    <Screen title="Haftalık hikâyeler" subtitle="Pazartesi ve cuma tebrikleri, yalnızca hikâye olarak" hasNativeHeader>
      {/* Kartlar arasında boşluk (Screen çocuklarına boşluk koymaz). */}
      <View style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.sm }}>
        <AppText variant="body">
          Her pazartesi <AppText variant="bodyStrong">"Mutlu haftalar"</AppText>, her cuma <AppText variant="bodyStrong">"Hayırlı cumalar"</AppText> hikâyesi paylaşılır. Akışa gönderi düşmez; yalnızca Facebook ve Instagram hikâyesinde 24 saat görünür.
        </AppText>
        <AppText variant="caption" color="textSecondary">
          Nasıl çalışır: Görseller önümüzdeki 4 ay için Havuz'da hazırlanır. Siz kontrol edip onaylarsınız; saati gelince sunucu hikâyeyi kendisi paylaşır. Günler geçtikçe yeni haftaların görselleri hazırlanır.
        </AppText>
      </Card>

      <Card padded={false} style={{ overflow: 'hidden' }}>
        <SwitchRow title="Haftalık hikâyeler" subtitle={prefs.enabled ? 'Açık' : 'Kapalı'} value={prefs.enabled} onValueChange={(v) => update({ enabled: v })} last={!prefs.enabled} />
        {prefs.enabled ? (
          <>
            <SwitchRow title='Pazartesi · "Mutlu haftalar"' value={prefs.monday} onValueChange={(v) => update({ monday: v })} />
            <SwitchRow title='Cuma · "Hayırlı cumalar"' value={prefs.friday} onValueChange={(v) => update({ friday: v })} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.md, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.md, minHeight: 56 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="body">Paylaşım saati</AppText>
                <AppText variant="caption" color="textSecondary">
                  Onaylanmış hikâyelerin saati de değişir
                </AppText>
              </View>
              <DateField mode="time" minuteInterval={5} value={timeDate(prefs.time)} onChange={(d) => update({ time: hhmmOf(d) })} accessibilityLabel="Paylaşım saati" />
            </View>
            <SwitchRow title="Facebook hikâyesi" value={prefs.fb} onValueChange={(v) => update({ fb: v })} />
            <SwitchRow title="Instagram hikâyesi" value={prefs.ig} onValueChange={(v) => update({ ig: v })} last />
          </>
        ) : null}
      </Card>

      {prefs.enabled && sum ? (
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="heading">Önümüzdeki 4 ay</AppText>
          <AppText variant="body">
            {sum.days} hikâye günü · {sum.approved} onaylı · {sum.ready} onay bekliyor
          </AppText>
          {sum.days - sum.approved - sum.ready > 0 ? (
            <AppText variant="caption" color="textSecondary">
              {sum.days - sum.approved - sum.ready} günün görselleri sırayla hazırlanıyor (yakın tarihler önce).
            </AppText>
          ) : null}
          {sum.next ? <Button title="Onay bekleyenleri gör" onPress={() => router.push({ pathname: '/havuz/[key]', params: { key: sum.next! } })} /> : null}
          <Button title="Takvimde gör" variant="secondary" onPress={() => router.push('/takvim')} />
        </Card>
      ) : null}

      {prefs.enabled && !server ? (
        <Card style={{ gap: t.spacing.xs }}>
          <AppText variant="heading">Otomatik paylaşım için</AppText>
          <AppText variant="caption" color="textSecondary">
            Hikâyeleri sunucu paylaşır; bunun için Facebook Sayfanız ve Instagram hesabınız bağlı olmalı, uygulama da web sürümüne bağlı olmalı. Bağlı değilse hikâye saatinde bildirim gelir, hazır hikâyeyi tek dokunuşla elle paylaşırsınız.
          </AppText>
          <Button title="Web ve eşitleme" variant="secondary" onPress={() => router.push('/esitleme')} />
        </Card>
      ) : null}
      </View>
    </Screen>
  );
}
