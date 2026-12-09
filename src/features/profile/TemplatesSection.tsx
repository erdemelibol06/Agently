import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Switch, useWindowDimensions, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppText, Button, Card, SegmentedControl, SwitchRow } from '@/components';
import { getAllPoolItems } from '@/db/poolRepository';
import { sampleDay } from '@/features/ai/samples';
import { PostCanvas, type Brand } from '@/features/templates/PostCanvas';
import { StoryCanvas } from '@/features/templates/StoryCanvas';
import { loadBrand, loadTemplatePrefs, saveTemplatePrefs } from '@/features/templates/useBrand';
import { loadCustomTemplates } from '@/features/templates/customTemplates';
import { mediaUri } from '@/lib/media';
import { allTemplates, DEFAULT_TEMPLATE_PREFS, dateEyebrow, enabledTemplates, isCustomTemplateId, isEnabled, isTemplateId, MULTI_PAGE_TEMPLATES, TEMPLATE_GROUPS, type Headline, type LogoPlate, type TemplateDef, type TemplateId, type TemplatePrefs } from '@/lib/templates/templates';
import { todayIso } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

export function TemplatesSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const [customCount, setCustomCount] = useState(0);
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

  // Şablon ekleme ekranından dönünce liste tazelenir; silinen şablon seçiliyse varsayılana dönülür.
  useFocusEffect(
    useCallback(() => {
      loadCustomTemplates(db).then((list) => {
        setCustomCount(list.length);
        setPrefs((p) =>
          p
            ? {
                ...p,
                defaultId: isTemplateId(p.defaultId) ? p.defaultId : DEFAULT_TEMPLATE_PREFS.defaultId,
                infoId: isTemplateId(p.infoId) ? p.infoId : DEFAULT_TEMPLATE_PREFS.infoId,
                storyId: isTemplateId(p.storyId) ? p.storyId : DEFAULT_TEMPLATE_PREFS.storyId,
              }
            : p,
        );
      });
    }, [db]),
  );

  if (!brand || !prefs) return null;
  const set = (patch: Partial<TemplatePrefs>) => setPrefs({ ...prefs, ...patch });

  /** Varsayılanlar kapatılan şablonda kalmasın: grubun ilk açık şablonuna geçer. */
  const fixDefaults = (p: TemplatePrefs): TemplatePrefs => {
    const firstOn = (group: TemplateDef['group'], cur: TemplateId) => (isEnabled(p, cur) ? cur : (enabledTemplates(p, group)[0]?.id ?? cur));
    const storyPool = enabledTemplates(p).filter((x) => !MULTI_PAGE_TEMPLATES.includes(x.id));
    return {
      ...p,
      defaultId: firstOn('gonderi', p.defaultId),
      infoId: firstOn('bilgi', p.infoId),
      storyId: isEnabled(p, p.storyId) ? p.storyId : (storyPool[0]?.id ?? p.storyId),
    };
  };

  const toggleTemplate = (id: TemplateId, on: boolean, group: TemplateDef['group']) => {
    if (!on && enabledTemplates(prefs, group).length <= 1) return; // Her grupta en az bir şablon açık kalır.
    const disabled = on ? prefs.disabled.filter((x) => x !== id) : [...prefs.disabled, id];
    setPrefs(fixDefaults({ ...prefs, disabled }));
  };

  const setGroup = (group: TemplateDef['group'], on: boolean) => {
    const ids = allTemplates().filter((x) => x.group === group).map((x) => x.id);
    const keep = group === 'bilgi' ? prefs.infoId : prefs.defaultId;
    const disabled = on ? prefs.disabled.filter((x) => !ids.includes(x)) : [...new Set([...prefs.disabled, ...ids.filter((x) => x !== keep)])];
    setPrefs(fixDefaults({ ...prefs, disabled }));
  };

  const enabledCount = enabledTemplates(prefs).length;
  const full = width - t.sizes.screenPadding * 2;
  const mini = (full - t.spacing.md) / 2;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Şablonlar"
      subtitle="Kullanmak istediğiniz şablonları açın; Havuz'da yalnızca açık şablonlar listelenir. Görsele dokunarak varsayılanı seçin."
      onSubmit={async () => {
        await saveTemplatePrefs(db, prefs);
        return true;
      }}
    >
      <View style={{ borderRadius: t.radius.lg, overflow: 'hidden', alignSelf: 'center' }}>
        <PostCanvas width={full} imageUri={sample} template={prefs.defaultId} prefs={prefs} brand={brand} headline={headline} />
      </View>
      <AppText variant="caption" color="textSecondary" align="center">
        {allTemplates().length} şablondan {enabledCount} tanesi açık{customCount > 0 ? ` (${customCount} tanesi sizin)` : ''}.
      </AppText>

      <Card style={{ gap: t.spacing.sm }}>
        <AppText variant="label">Kendi şablonlarınız</AppText>
        <AppText variant="caption" color="textSecondary">
          Kendi tasarladığınız çerçeveyi ya da alt bandı (logo, telefon, sosyal medya…) ekleyin; fotoğrafın üzerine konur. PNG, JPG ya da HEIC seçebilirsiniz, uygulama PNG'ye çevirir. İstediğiniz kadar şablon ekleyebilirsiniz.
        </AppText>
        <Button title="Kendi şablonunu ekle" icon="plus" variant="secondary" onPress={() => router.push('/sablon-ekle')} />
      </Card>

      <Card padded={false}>
        <SwitchRow
          title="Her içerikte farklı şablon"
          subtitle="Açıksa her içerik, açık şablonlar arasından farklı bir şablonla hazırlanır (karusel hariç). Kapalıysa varsayılan şablon kullanılır."
          value={prefs.variety}
          onValueChange={(v) => set({ variety: v })}
          last
        />
      </Card>

      {TEMPLATE_GROUPS.map(({ id: group, label, hint }) => {
        const selected = group === 'bilgi' ? prefs.infoId : prefs.defaultId;
        return (
          <View key={group} style={{ gap: t.spacing.sm }}>
            <View style={{ paddingHorizontal: t.spacing.xs, gap: 2 }}>
              <AppText variant="overline" color="textSecondary">
                {label.toLocaleUpperCase('tr-TR')}
              </AppText>
              <AppText variant="caption" color="textSecondary">
                {hint}. Görsele dokunun: varsayılan olur (✓). Anahtarla açıp kapatın.
              </AppText>
              <View style={{ flexDirection: 'row', gap: t.spacing.lg, marginTop: 2 }}>
                <AppText variant="caption" color="primary" onPress={() => setGroup(group, true)} accessibilityRole="button">
                  Tümünü aç
                </AppText>
                <AppText variant="caption" color="primary" onPress={() => setGroup(group, false)} accessibilityRole="button">
                  Tümünü kapat
                </AppText>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md }}>
              {allTemplates().filter((tp) => tp.group === group).map((tp) => {
                const on = tp.id === selected;
                const enabled = isEnabled(prefs, tp.id);
                return (
                  <View key={tp.id} style={{ width: mini, gap: t.spacing.xs, opacity: enabled ? 1 : 0.45 }}>
                  <Pressable
                    onPress={() => {
                      const disabled = prefs.disabled.filter((x) => x !== tp.id);
                      setPrefs({ ...prefs, disabled, ...(group === 'bilgi' ? { infoId: tp.id } : { defaultId: tp.id }) });
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${tp.name}: ${tp.description}`}
                    style={{ gap: t.spacing.xs }}
                  >
                    <View style={{ borderRadius: t.radius.md, overflow: 'hidden', borderWidth: on ? 3 : 1, borderColor: on ? t.colors.primary : t.colors.border }}>
                      <PostCanvas
                        width={mini - (on ? 6 : 2)}
                        imageUri={sample}
                        template={tp.id}
                        prefs={prefs}
                        brand={brand}
                        headline={group === 'bilgi' ? { ...headline, title: 'Kasko neleri kapsar?', subtitle: 'Kasko Sigortası', eyebrow: undefined, icon: 'car' } : headline}
                      />
                    </View>
                    <AppText variant="label" color={on ? 'primary' : 'text'}>
                      {on ? `✓ ${tp.name}` : tp.name}
                    </AppText>
                    <AppText variant="caption" color="textSecondary" numberOfLines={2}>
                      {tp.description}
                    </AppText>
                  </Pressable>
                  {isCustomTemplateId(tp.id) ? (
                    <AppText variant="caption" color="primary" accessibilityRole="button" onPress={() => router.push({ pathname: '/sablon-ekle', params: { id: tp.id } })}>
                      Düzenle ya da sil
                    </AppText>
                  ) : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <AppText variant="caption" color={enabled ? 'success' : 'textTertiary'}>
                      {enabled ? 'Kullanılıyor' : 'Kullanılmıyor'}
                    </AppText>
                    <Switch
                      value={enabled}
                      onValueChange={(v) => toggleTemplate(tp.id, v, group)}
                      trackColor={{ true: t.colors.primary, false: t.colors.borderStrong }}
                      accessibilityLabel={`${tp.name} şablonunu kullan`}
                    />
                  </View>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}

      <View style={{ gap: t.spacing.sm }}>
        <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
          Hikâye (9:16) şablonu
        </AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.md, alignItems: 'flex-start' }}>
          <View style={{ borderRadius: t.radius.md, overflow: 'hidden' }}>
            <StoryCanvas width={mini * 0.8} imageUri={sample} template={prefs.storyId} prefs={prefs} brand={brand} headline={headline} />
          </View>
          <View style={{ flex: 1, gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.xs }}>
            {enabledTemplates(prefs).filter((tp) => !MULTI_PAGE_TEMPLATES.includes(tp.id)).map((tp) => {
              const on = tp.id === prefs.storyId;
              return (
                <Pressable
                  key={tp.id}
                  onPress={() => set({ storyId: tp.id })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={{
                    paddingVertical: t.spacing.xs + 2,
                    paddingHorizontal: t.spacing.sm + 2,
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
            </View>
            <AppText variant="caption" color="textSecondary">
              Onaylanan her içeriğin bir de hikâye sürümü hazırlanır; Havuz'daki Onaylandı bölümünden hikâye olarak paylaşabilirsiniz.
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
