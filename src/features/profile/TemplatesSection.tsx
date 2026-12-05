import React, { useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, SegmentedControl, SwitchRow } from '@/components';
import { getAllPoolItems } from '@/db/poolRepository';
import { sampleDay } from '@/features/ai/samples';
import { PostCanvas, type Brand } from '@/features/templates/PostCanvas';
import { StoryCanvas } from '@/features/templates/StoryCanvas';
import { loadBrand, loadTemplatePrefs, saveTemplatePrefs } from '@/features/templates/useBrand';
import { mediaUri } from '@/lib/media';
import { dateEyebrow, TEMPLATE_GROUPS, TEMPLATES, type Headline, type LogoPlate, type TemplatePrefs } from '@/lib/templates/templates';
import { todayIso } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

export function TemplatesSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const { width } = useWindowDimensions();
  const [brand, setBrand] = useState<Brand | null>(null);
  const [prefs, setPrefs] = useState<TemplatePrefs | null>(null);
  const [sample, setSample] = useState<string | null>(null);
  const [headline, setHeadline] = useState<Headline>({
    title: 'Öğretmenler Günü',
    subtitle: 'Kutlu olsun',
    icon: 'book',
    card: {
      question: 'Kasko neleri kapsar?',
      answer: 'Kasko, aracınızda oluşabilecek hasarları poliçede yazan teminatlar kapsamında karşılar.',
      points: ['Kaza yerini fotoğraflayın', 'Tutanak düzenleyin', 'Acentenize haber verin'],
    },
  });

  useEffect(() => {
    (async () => {
      const [b, p, items, day] = await Promise.all([loadBrand(db), loadTemplatePrefs(db), getAllPoolItems(db), sampleDay(db)]);
      setBrand(b);
      setPrefs(p);
      const last = items[items.length - 1];
      if (last) setSample(mediaUri(last.fileName));
      setHeadline((h) => ({ ...h, title: day.name, subtitle: day.solemn ? 'Saygıyla anıyoruz' : 'Kutlu olsun', eyebrow: dateEyebrow(todayIso()) }));
    })();
  }, [db]);

  if (!brand || !prefs) return null;
  const set = (patch: Partial<TemplatePrefs>) => setPrefs({ ...prefs, ...patch });
  const full = width - t.sizes.screenPadding * 2;
  const mini = (full - t.spacing.md) / 2;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Şablonlar"
      subtitle="Logo, telefon ve başlığın görsellerdeki yeri. Havuzda her görsel için ayrıca değiştirilebilir."
      onSubmit={async () => {
        await saveTemplatePrefs(db, prefs);
        return true;
      }}
    >
      <View style={{ borderRadius: t.radius.lg, overflow: 'hidden', alignSelf: 'center' }}>
        <PostCanvas width={full} imageUri={sample} template={prefs.defaultId} prefs={prefs} brand={brand} headline={headline} />
      </View>

      {TEMPLATE_GROUPS.map(({ id: group, label }) => (
        <View key={group} style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            {label}
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md }}>
            {TEMPLATES.filter((tp) => tp.group === group).map((tp) => {
              const on = tp.id === prefs.defaultId;
              return (
                <Pressable
                  key={tp.id}
                  onPress={() => set({ defaultId: tp.id })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${tp.name}: ${tp.description}`}
                  style={{ width: mini, gap: t.spacing.xs }}
                >
                  <View style={{ borderRadius: t.radius.md, overflow: 'hidden', borderWidth: on ? 3 : 1, borderColor: on ? t.colors.primary : t.colors.border }}>
                    <PostCanvas width={mini - (on ? 6 : 2)} imageUri={sample} template={tp.id} prefs={prefs} brand={brand} headline={group === 'bilgi' ? { ...headline, title: 'Kasko neleri kapsar?', subtitle: 'Kasko Sigortası', eyebrow: undefined, icon: 'car' } : headline} />
                  </View>
                  <AppText variant="label" color={on ? 'primary' : 'text'}>
                    {tp.name}
                  </AppText>
                  <AppText variant="caption" color="textSecondary" numberOfLines={2}>
                    {tp.description}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      <View style={{ gap: t.spacing.sm }}>
        <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
          Hikâye (9:16) şablonu
        </AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.md, alignItems: 'flex-start' }}>
          <View style={{ borderRadius: t.radius.md, overflow: 'hidden' }}>
            <StoryCanvas width={mini * 0.8} imageUri={sample} template={prefs.storyId} prefs={prefs} brand={brand} headline={headline} />
          </View>
          <View style={{ flex: 1, gap: t.spacing.sm }}>
            {TEMPLATES.map((tp) => {
              const on = tp.id === prefs.storyId;
              return (
                <Pressable
                  key={tp.id}
                  onPress={() => set({ storyId: tp.id })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={{
                    paddingVertical: t.spacing.sm,
                    paddingHorizontal: t.spacing.md,
                    borderRadius: t.radius.md,
                    borderWidth: on ? 2 : 1,
                    borderColor: on ? t.colors.primary : t.colors.border,
                    backgroundColor: on ? t.colors.infoSoft : t.colors.surface,
                  }}
                >
                  <AppText variant="label" color={on ? 'primary' : 'text'}>
                    {tp.name}
                  </AppText>
                </Pressable>
              );
            })}
            <AppText variant="caption" color="textSecondary">
              Onaylanan her içeriğin bir de hikâye sürümü hazırlanır; Hazır bölümünden hikâye olarak paylaşabilirsiniz.
            </AppText>
          </View>
        </View>
      </View>

      <View style={{ gap: t.spacing.sm }}>
        <AppText variant="label">Logo zemini</AppText>
        <SegmentedControl<LogoPlate>
          options={[
            { value: 'none', label: 'Yalnızca logo' },
            { value: 'light', label: 'Açık zemin' },
            { value: 'dark', label: 'Koyu zemin' },
          ]}
          value={prefs.logoPlate}
          onChange={(v) => set({ logoPlate: v })}
          accessibilityLabel="Logo zemini"
        />
        <AppText variant="caption" color="textSecondary">
          Logonuz görselin üstünde zor okunuyorsa logonun hemen çevresine küçük bir zemin ekleyebilirsiniz.
        </AppText>
      </View>

      <Card padded={false}>
        <SwitchRow title="Logo" value={prefs.showLogo} onValueChange={(v) => set({ showLogo: v })} subtitle={brand.logoUri ? undefined : 'Logo yüklenmedi; yerine acente adı yazılır.'} />
        <SwitchRow title="Telefon" value={prefs.showPhone} onValueChange={(v) => set({ showPhone: v })} />
        <SwitchRow title="Web adresi" value={prefs.showWebsite} onValueChange={(v) => set({ showWebsite: v })} subtitle={brand.website ? undefined : 'Profilde web adresi yok.'} />
        <SwitchRow title="Başlık ve tebrik" value={prefs.showHeadline} onValueChange={(v) => set({ showHeadline: v })} subtitle="Ör. “Öğretmenler Günü · Kutlu olsun”" />
        <SwitchRow title="Tarih etiketi" value={prefs.showDate} onValueChange={(v) => set({ showDate: v })} subtitle="Başlığın üstünde “24 KASIM” gibi" last />
      </Card>

      <AppText variant="caption" color="textSecondary">
        Logo, telefon, web adresi, renkler ve yazı stili Profil bölümünden gelir (Acente bilgileri ve Kurumsal kimlik).
      </AppText>
    </SectionScaffold>
  );
}
