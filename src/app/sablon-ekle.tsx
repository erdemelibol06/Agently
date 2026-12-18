import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, Screen, SegmentedControl, SwitchRow, TextField, useLayout } from '@/components';
import { getAllPoolItems } from '@/db/poolRepository';
import { convertToPng, type ConvertedTemplate, deleteCustomTemplate, loadCustomTemplates, pickTemplateImage, saveCustomTemplate } from '@/features/templates/customTemplates';
import { PostCanvas, type Brand } from '@/features/templates/PostCanvas';
import { loadBrand, loadTemplatePrefs } from '@/features/templates/useBrand';
import { deleteMedia, mediaUri } from '@/lib/media';
import { PLACEMENT_LABELS, type CustomPlacement, type CustomTemplate, type CustomTemplateId, type TemplatePrefs } from '@/lib/templates/templates';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

/** Görselin oranından önerilen yer: geniş görsel bant, 4:5'e yakın görsel tam çerçeve. */
function suggestPlacement(aspect: number): CustomPlacement {
  return aspect >= 1.8 ? 'alt' : 'tam';
}

const PLACEMENT_HINT: Record<CustomPlacement, string> = {
  tam: 'Görsel, gönderinin tamamını kaplar (4:5, ör. 1080 × 1350). Ortası saydam (boş) bir PNG kullanın; fotoğraf saydam yerlerden görünür.',
  alt: 'Görsel, gönderinin altına yerleşir. Logo, telefon ve sosyal medya bandı için uygundur. Aşağıdan boyutunu ve yerini seçin.',
  ust: 'Görsel, gönderinin üstüne yerleşir; başlık bu durumda altta yazılır. Aşağıdan boyutunu ve yerini seçin.',
};

type VariantKey = 'dogal' | 'orta' | 'bosluklu' | 'tam';
interface Variant {
  key: VariantKey;
  label: string;
  size: number;
  align: NonNullable<CustomTemplate['align']>;
  inset: boolean;
}

/** Bant için görünüm seçenekleri: asıl boyut, ortada, kenardan boşluklu, tam genişlik. */
function variantsFor(natural: number, align: Variant['align']): Variant[] {
  const n = Math.min(1, Math.max(0.3, natural));
  const list: Variant[] = [{ key: 'dogal', label: 'Asıl boyutu', size: n, align, inset: false }];
  if (n < 0.92 && align !== 'orta') list.push({ key: 'orta', label: 'Ortada', size: n, align: 'orta', inset: false });
  list.push({ key: 'bosluklu', label: 'Kenardan boşluklu', size: Math.min(n, 0.9), align: n < 0.92 ? align : 'orta', inset: true });
  if (n < 0.92) list.push({ key: 'tam', label: 'Tam genişlik', size: 1, align: 'orta', inset: false });
  return list;
}

/** Kayıtlı şablonun hangi görünüme denk geldiği (asıl boyut, şablonun kayıtlı boyutudur). */
function variantOf(c: CustomTemplate): VariantKey {
  return c.inset ? 'bosluklu' : 'dogal';
}

/** Kendi şablonunu ekle / düzenle: görsel seçilir, PNG'ye çevrilir, yeri ve başlık seçilir. */
export default function CustomTemplateScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { width } = useLayout();
  const [brand, setBrand] = useState<Brand | null>(null);
  const [prefs, setPrefs] = useState<TemplatePrefs | null>(null);
  const [sample, setSample] = useState<string | null>(null);
  const [existing, setExisting] = useState<CustomTemplate | null>(null);
  const [name, setName] = useState('');
  const [file, setFile] = useState<{ fileName: string; aspect: number; cleared?: boolean; source?: string; natural?: number; align?: Variant['align'] } | null>(null);
  const [chosen, setChosen] = useState<VariantKey[]>(['dogal']);
  const [placement, setPlacement] = useState<CustomPlacement>('tam');
  const [showHeadline, setShowHeadline] = useState(true);
  const [group, setGroup] = useState<CustomTemplate['group']>('gonderi');
  const [converting, setConverting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  /** Kaydedilmeden bırakılan yeni PNG'ler ekrandan çıkınca silinir. */
  const pending = useRef<string[]>([]);
  const saved = useRef(false);

  useEffect(() => {
    (async () => {
      const [b, p, items, list] = await Promise.all([loadBrand(db), loadTemplatePrefs(db), getAllPoolItems(db), loadCustomTemplates(db)]);
      setBrand(b);
      setPrefs(p);
      const photo = [...items].reverse().find((i) => i.kind !== 'video');
      if (photo) setSample(mediaUri(photo.fileName));
      const ex = id ? list.find((c) => c.id === id) : undefined;
      if (ex) {
        setExisting(ex);
        setName(ex.name);
        setFile({ fileName: ex.fileName, aspect: ex.aspect, source: ex.source, natural: ex.size ?? 1, align: ex.align ?? 'orta' });
        setChosen([variantOf(ex)]);
        setPlacement(ex.placement);
        setShowHeadline(ex.showHeadline);
        setGroup(ex.group);
      }
      setLoaded(true);
    })();
    return () => {
      const keep = saved.current ? 1 : 0;
      // Kaydedildiyse son seçilen dosya kullanılıyor; diğerleri (ve kaydedilmediyse hepsi) silinir.
      deleteMedia(pending.current.slice(0, pending.current.length - keep));
    };
  }, [db, id]);

  const pick = async () => {
    const r = await pickTemplateImage();
    if (r.status === 'denied') {
      Alert.alert('İzin gerekli', 'Şablon görselini seçmek için fotoğraflara erişim izni verin (Ayarlar > Agently > Fotoğraflar).');
      return;
    }
    if (r.status !== 'ok') return;
    setConverting(true);
    try {
      const png: ConvertedTemplate = await convertToPng(r.uri);
      pending.current.push(png.fileName);
      setFile({ ...png, natural: png.natural ?? 1, align: png.align ?? 'orta' });
      setChosen(['dogal']);
      setPlacement(png.placement && png.placement !== 'tam' ? png.placement : suggestPlacement(png.aspect));
    } catch (e) {
      Alert.alert('Görsel PNG\'ye çevrilemedi', (e as Error).message);
    } finally {
      setConverting(false);
    }
  };

  const variants = file && placement !== 'tam' ? variantsFor(file.natural ?? 1, file.align ?? 'orta') : [];
  const picked = variants.filter((v) => chosen.includes(v.key));

  const save = async () => {
    if (!file) return;
    setSaving(true);
    try {
      const base = { fileName: file.fileName, aspect: file.aspect, placement, showHeadline, group, source: file.source };
      if (placement === 'tam' || picked.length === 0) {
        await saveCustomTemplate(db, { ...base, name }, existing?.id);
      } else {
        // Seçilen her görünüm ayrı şablon olur; düzenlemede ilki mevcut şablonun yerine geçer.
        const many = picked.length > 1;
        for (let i = 0; i < picked.length; i++) {
          const v = picked[i];
          const label = many ? `${name.trim() || 'Şablonum'} · ${v.label}` : name;
          await saveCustomTemplate(db, { ...base, name: label, size: v.size, align: v.align, inset: v.inset }, i === 0 ? existing?.id : undefined);
        }
      }
      saved.current = pending.current[pending.current.length - 1] === file.fileName;
      if (!saved.current) pending.current = pending.current.filter((f) => f !== file.fileName);
      goBack();
    } catch (e) {
      Alert.alert('Şablon kaydedilemedi', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    Alert.alert(`"${existing.name}" silinsin mi?`, 'Şablon ve görseli silinir. Bu şablonu kullanan içerikler varsayılan şablonla gösterilir.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await deleteCustomTemplate(db, existing.id as CustomTemplateId);
          goBack();
        },
      },
    ]);
  };

  if (!loaded || !brand || !prefs) return null;
  const full = width - t.sizes.screenPadding * 2;
  const templateOf = (v?: Variant): CustomTemplate | undefined =>
    file
      ? {
          id: (existing?.id ?? 'ozel-onizleme') as CustomTemplateId,
          name: name || 'Şablonum',
          fileName: file.fileName,
          aspect: file.aspect,
          placement,
          showHeadline,
          group,
          ...(v ? { size: v.size, align: v.align, inset: v.inset } : null),
        }
      : undefined;
  const preview = templateOf(placement === 'tam' ? undefined : (picked[0] ?? variants[0]));
  const sampleHeadline = { title: group === 'bilgi' ? 'Kasko neleri kapsar?' : 'Öğretmenler Günü', subtitle: group === 'bilgi' ? 'Kasko Sigortası' : 'Kutlu olsun' };
  const cellW = (full - t.spacing.md) / 2;
  const toggle = (k: VariantKey) => setChosen((c) => (c.includes(k) ? (c.length > 1 ? c.filter((x) => x !== k) : c) : [...c, k]));

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen
        title={existing ? 'Şablonu düzenle' : 'Kendi şablonunu ekle'}
        subtitle="Kendi çerçevenizi ya da bandınızı fotoğrafın üzerine koyun"
        hasNativeHeader
        footer={
          file ? (
            <Button
              title={picked.length > 1 ? `${picked.length} şablonu ekle` : existing ? 'Kaydet' : 'Şablonu ekle'}
              loading={saving}
              onPress={save}
            />
          ) : undefined
        }
      >
        <View style={{ gap: t.spacing.lg }}>
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="label">1. Görseli seçin</AppText>
            <AppText variant="caption" color="textSecondary">
              Logonuz, telefonunuz, sosyal medya hesaplarınız olan çerçeve ya da bant tasarımınız. PNG, JPG ya da HEIC seçebilirsiniz; uygulama PNG'ye çevirip saklar. Arkası beyaz ya da düz renkliyse uygulama o zemini kendisi saydam yapar.
            </AppText>
            <Button title={file ? 'Başka görsel seç' : 'Görsel seç'} icon="image" variant="secondary" loading={converting} onPress={pick} />
            {converting ? (
              <View style={{ flexDirection: 'row', gap: t.spacing.sm, alignItems: 'center' }}>
                <ActivityIndicator color={t.colors.textSecondary} />
                <AppText variant="caption" color="textSecondary">
                  PNG'ye çevriliyor…
                </AppText>
              </View>
            ) : null}
            {!converting && file?.cleared ? (
              <AppText variant="caption" color="success">
                Görselin arkası düz renkti; fotoğrafın görünmesi için tasarımın dışındaki zemin saydam yapıldı. Önizlemeden kontrol edin.
              </AppText>
            ) : null}
          </Card>

          {preview ? (
            <>
              <View style={{ gap: t.spacing.xs }}>
                <AppText variant="label">Önizleme</AppText>
                <View style={{ borderRadius: t.radius.lg, overflow: 'hidden', alignSelf: 'center', borderWidth: 1, borderColor: t.colors.border }}>
                  <PostCanvas
                    width={full}
                    imageUri={sample}
                    template={preview.id}
                    customOverride={preview}
                    prefs={prefs}
                    brand={brand}
                    headline={sampleHeadline}
                  />
                </View>
                {!sample ? (
                  <AppText variant="caption" color="textTertiary" align="center">
                    Havuz'da görsel olunca önizleme o fotoğrafla gösterilir.
                  </AppText>
                ) : null}
              </View>

              {variants.length > 1 ? (
                <View style={{ gap: t.spacing.sm }}>
                  <AppText variant="label">Görünüm seçenekleri</AppText>
                  <AppText variant="caption" color="textSecondary">
                    Beğendiklerinize dokunun; birden fazlasını seçerseniz her biri ayrı şablon olarak eklenir.
                  </AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md }}>
                    {variants.map((v) => {
                      const on = chosen.includes(v.key);
                      const tp = templateOf(v)!;
                      return (
                        <Pressable
                          key={v.key}
                          onPress={() => toggle(v.key)}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: on }}
                          accessibilityLabel={v.label}
                          style={{ width: cellW, gap: 6 }}
                        >
                          <View style={{ borderRadius: t.radius.md, overflow: 'hidden', borderWidth: on ? 3 : 1, borderColor: on ? t.colors.primary : t.colors.border }}>
                            <PostCanvas width={cellW - (on ? 6 : 2)} imageUri={sample} template={tp.id} customOverride={tp} prefs={prefs} brand={brand} headline={sampleHeadline} />
                            {on ? (
                              <View style={{ position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: t.colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                                <Icon name="check" size={16} color="#FFFFFF" />
                              </View>
                            ) : null}
                          </View>
                          <AppText variant="caption" align="center" color={on ? 'primary' : 'textSecondary'} style={{ fontFamily: on ? t.fonts.semibold : t.fonts.regular }}>
                            {v.label}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              <Card style={{ gap: t.spacing.md }}>
                <AppText variant="label">2. Ayarlar</AppText>
                <TextField label="Şablonun adı" value={name} placeholder="ör. Acente bandım" onChangeText={setName} />
                <View style={{ gap: t.spacing.xs }}>
                  <AppText variant="caption" color="textSecondary">
                    Görselin yeri
                  </AppText>
                  <SegmentedControl<CustomPlacement>
                    options={(['tam', 'alt', 'ust'] as CustomPlacement[]).map((v) => ({ value: v, label: PLACEMENT_LABELS[v] }))}
                    value={placement}
                    onChange={setPlacement}
                    accessibilityLabel="Görselin yeri"
                  />
                  <AppText variant="caption" color="textTertiary">
                    {PLACEMENT_HINT[placement]}
                  </AppText>
                </View>
                <View style={{ gap: t.spacing.xs }}>
                  <AppText variant="caption" color="textSecondary">
                    Hangi içeriklerde kullanılsın?
                  </AppText>
                  <SegmentedControl<CustomTemplate['group']>
                    options={[
                      { value: 'gonderi', label: 'Özel gün ve gündem' },
                      { value: 'bilgi', label: 'Ürün ve sözlük' },
                    ]}
                    value={group}
                    onChange={setGroup}
                    accessibilityLabel="Kullanım"
                  />
                </View>
              </Card>
              <Card padded={false}>
                <SwitchRow
                  title="Başlığı yaz"
                  subtitle="Gün adı ya da konu (ör. “Öğretmenler Günü · Kutlu olsun”) fotoğrafın üzerine yazılır. Tasarımınızda yazı alanı yoksa açık bırakın."
                  value={showHeadline}
                  onValueChange={setShowHeadline}
                  last
                />
              </Card>
              <AppText variant="caption" color="textSecondary">
                Logo, telefon ve web adresi ayrıca çizilmez; tasarımınızda olanlar görünür. Eklediğiniz şablon Şablonlar listesinde açık gelir; dokunarak varsayılan yapabilirsiniz.
              </AppText>
            </>
          ) : null}

          {existing ? <Button title="Bu şablonu sil" variant="danger" icon="trash" onPress={remove} /> : null}
        </View>
      </Screen>
    </>
  );
}
