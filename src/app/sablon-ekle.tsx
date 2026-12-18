import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, SegmentedControl, SwitchRow, TextField, useLayout } from '@/components';
import { getAllPoolItems } from '@/db/poolRepository';
import { convertToPng, deleteCustomTemplate, loadCustomTemplates, pickTemplateImage, saveCustomTemplate } from '@/features/templates/customTemplates';
import { PostCanvas, type Brand } from '@/features/templates/PostCanvas';
import { loadBrand, loadTemplatePrefs } from '@/features/templates/useBrand';
import { deleteMedia, mediaUri } from '@/lib/media';
import { PLACEMENT_LABELS, type CustomPlacement, type CustomTemplate, type CustomTemplateId, type TemplatePrefs } from '@/lib/templates/templates';
import { useTheme } from '@/theme';

/** Görselin oranından önerilen yer: geniş görsel bant, 4:5'e yakın görsel tam çerçeve. */
function suggestPlacement(aspect: number): CustomPlacement {
  return aspect >= 1.8 ? 'alt' : 'tam';
}

const PLACEMENT_HINT: Record<CustomPlacement, string> = {
  tam: 'Görsel, gönderinin tamamını kaplar (4:5, ör. 1080 × 1350). Ortası saydam (boş) bir PNG kullanın; fotoğraf saydam yerlerden görünür.',
  alt: 'Görsel, gönderinin altına tam genişlikte yerleşir (ör. 1080 × 200). Logo, telefon ve sosyal medya bandı için uygundur.',
  ust: 'Görsel, gönderinin üstüne tam genişlikte yerleşir; başlık bu durumda altta yazılır.',
};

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
  const [file, setFile] = useState<{ fileName: string; aspect: number; cleared?: boolean } | null>(null);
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
        setFile({ fileName: ex.fileName, aspect: ex.aspect });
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
      const png = await convertToPng(r.uri);
      pending.current.push(png.fileName);
      setFile(png);
      if (!existing || png.placement) setPlacement(png.placement && png.placement !== 'tam' ? png.placement : suggestPlacement(png.aspect));
    } catch (e) {
      Alert.alert('Görsel PNG\'ye çevrilemedi', (e as Error).message);
    } finally {
      setConverting(false);
    }
  };

  const save = async () => {
    if (!file) return;
    setSaving(true);
    try {
      await saveCustomTemplate(db, { name, fileName: file.fileName, aspect: file.aspect, placement, showHeadline, group }, existing?.id);
      saved.current = pending.current[pending.current.length - 1] === file.fileName;
      if (!saved.current) pending.current = pending.current.filter((f) => f !== file.fileName);
      router.back();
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
          router.back();
        },
      },
    ]);
  };

  if (!loaded || !brand || !prefs) return null;
  const full = width - t.sizes.screenPadding * 2;
  const preview: CustomTemplate | undefined = file
    ? { id: (existing?.id ?? 'ozel-onizleme') as CustomTemplateId, name: name || 'Şablonum', fileName: file.fileName, aspect: file.aspect, placement, showHeadline, group }
    : undefined;

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen
        title={existing ? 'Şablonu düzenle' : 'Kendi şablonunu ekle'}
        subtitle="Kendi çerçevenizi ya da bandınızı fotoğrafın üzerine koyun"
        hasNativeHeader
        footer={file ? <Button title={existing ? 'Kaydet' : 'Şablonu ekle'} loading={saving} onPress={save} /> : undefined}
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
                    headline={{ title: group === 'bilgi' ? 'Kasko neleri kapsar?' : 'Öğretmenler Günü', subtitle: group === 'bilgi' ? 'Kasko Sigortası' : 'Kutlu olsun' }}
                  />
                </View>
                {!sample ? (
                  <AppText variant="caption" color="textTertiary" align="center">
                    Havuz'da görsel olunca önizleme o fotoğrafla gösterilir.
                  </AppText>
                ) : null}
              </View>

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
