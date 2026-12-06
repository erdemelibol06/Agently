import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, TextField } from '@/components';
import { logoPalette } from './logoColors';
import type { LogoPalette } from '@/lib/brandColors';
import { getProfile, updateProfile, type FontStyle } from '@/db/repositories';
import * as v from '@/lib/validation';
import { fonts, useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

const PRESETS = ['#13233F', '#1F3A93', '#2B59C3', '#0F6E6E', '#1F7A4D', '#B3261E', '#C2571A', '#6B3FA0', '#3A3A3A', '#C8A24A'];

const FONT_STYLES: { id: FontStyle; name: string; description: string; family: string; transform?: 'uppercase' }[] = [
  { id: 'modern', name: 'Modern', description: 'Sade ve okunaklı', family: fonts.bold },
  { id: 'klasik', name: 'Klasik', description: 'Ciddi ve köklü', family: Platform.select({ ios: 'Georgia', default: 'serif' }) },
  { id: 'guclu', name: 'Güçlü', description: 'Büyük harf, dikkat çekici', family: fonts.bold, transform: 'uppercase' },
];

function ColorPicker({ label, value, onChange, error }: { label: string; value: string; onChange: (hex: string) => void; error?: string | null }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm + 2 }}>
        {PRESETS.map((c) => {
          const selected = c.toUpperCase() === value.toUpperCase();
          return (
            <Pressable
              key={c}
              onPress={() => onChange(c)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label} ${c}`}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                padding: 3,
                borderWidth: 2,
                borderColor: selected ? t.colors.text : 'transparent',
              }}
            >
              <View style={{ flex: 1, borderRadius: 18, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
                {selected ? <Icon name="check" size={18} color="#FFFFFF" strokeWidth={2.4} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <TextField
        label={`${label} (HEX)`}
        value={value}
        onChangeText={(text) => onChange(v.normalizeHex(text))}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={7}
        error={error}
      />
    </View>
  );
}

export function BrandSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState('');
  const [primary, setPrimary] = useState('#13233F');
  const [secondary, setSecondary] = useState('#2B59C3');
  const [fontStyle, setFontStyle] = useState<FontStyle>('modern');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<string | null>(null);
  const [palette, setPalette] = useState<LogoPalette | null>(null);
  const [paletteBusy, setPaletteBusy] = useState(false);
  const [paletteError, setPaletteError] = useState<string | null>(null);

  useEffect(() => {
    getProfile(db).then((p) => {
      setTitle(p.title);
      setPrimary(p.primaryColor);
      setSecondary(p.secondaryColor);
      setFontStyle(p.fontStyle);
      setLogoFile(p.logoFile);
      setLoaded(true);
    });
  }, [db]);

  const submit = async () => {
    const e = { primary: v.hexColor(primary), secondary: v.hexColor(secondary) };
    setErrors(e);
    if (e.primary || e.secondary) return false;
    setSaving(true);
    try {
      await updateProfile(db, { primaryColor: primary, secondaryColor: secondary, fontStyle });
      return true;
    } finally {
      setSaving(false);
    }
  };

  const fromLogo = async () => {
    if (!logoFile) return;
    setPaletteBusy(true);
    setPaletteError(null);
    try {
      const p = await logoPalette(logoFile);
      setPalette(p);
      if (!p.primary) setPaletteError('Logoda belirgin bir renk bulunamadı; renkleri aşağıdan seçebilirsiniz.');
      else {
        setPrimary(p.primary);
        if (p.secondary) setSecondary(p.secondary);
      }
    } catch {
      setPaletteError('Logonun renkleri okunamadı; renkleri aşağıdan seçebilirsiniz.');
    } finally {
      setPaletteBusy(false);
    }
  };

  if (!loaded) return null;
  const style = FONT_STYLES.find((f) => f.id === fontStyle) ?? FONT_STYLES[0];
  const previewOk = !v.hexColor(primary) && !v.hexColor(secondary);

  return (
    <SectionScaffold
      chrome={chrome}
      title="Kurumsal kimlik"
      subtitle="Renkleriniz ve yazı stiliniz hazırlanan görsellerde kullanılır."
      onSubmit={submit}
      saving={saving}
    >
      {/* Canlı önizleme */}
      <View
        accessibilityLabel="Görsel önizlemesi"
        style={{
          aspectRatio: 4 / 5,
          width: '62%',
          alignSelf: 'center',
          borderRadius: t.radius.lg,
          overflow: 'hidden',
          backgroundColor: previewOk ? `${secondary}1F` : t.colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth * 2,
          borderColor: t.colors.border,
        }}
      >
        <View style={{ padding: t.spacing.lg, flex: 1, gap: t.spacing.sm }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: previewOk ? secondary : t.colors.borderStrong }} />
          <AppText
            style={{
              fontFamily: style.family,
              fontSize: style.transform ? 18 : 21,
              lineHeight: 26,
              color: previewOk ? primary : t.colors.text,
              textTransform: style.transform,
              fontWeight: style.id === 'klasik' ? '700' : undefined,
            }}
          >
            Kasko poliçenizi tanıyor musunuz?
          </AppText>
        </View>
        <View
          style={{
            height: 40,
            backgroundColor: previewOk ? primary : t.colors.text,
            paddingHorizontal: t.spacing.md,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <AppText variant="tab" style={{ color: '#FFFFFF', fontFamily: fonts.semibold }} numberOfLines={1}>
            {title || 'Acente unvanı'}
          </AppText>
          <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: '#FFFFFF' }} />
        </View>
      </View>

      {logoFile ? (
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="label">Logonuzun renkleri</AppText>
          <AppText variant="caption" color="textSecondary">
            Logonuzdaki baskın renkler bulunup ana renk ve vurgu rengi olarak önerilir. Ana renk, üzerine beyaz yazı okunacak şekilde gerekirse koyulaştırılır. Beğenmezseniz aşağıdan değiştirebilirsiniz.
          </AppText>
          {palette && palette.colors.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm }}>
              {palette.colors.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setSecondary(c)}
                  onLongPress={() => setPrimary(c)}
                  accessibilityRole="button"
                  accessibilityLabel={`Logo rengi ${c}: dokunun vurgu rengi, basılı tutun ana renk olsun`}
                  style={{ alignItems: 'center', gap: 4 }}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c, borderWidth: 1, borderColor: t.colors.border }} />
                  <AppText variant="caption" color="textSecondary">
                    {c}
                  </AppText>
                </Pressable>
              ))}
            </View>
          ) : null}
          {paletteError ? (
            <AppText variant="caption" color="warning">
              {paletteError}
            </AppText>
          ) : null}
          <Button title={palette ? 'Logodan yeniden öner' : 'Renkleri logodan al'} icon="palette" size="small" variant="secondary" loading={paletteBusy} onPress={fromLogo} />
        </Card>
      ) : null}

      <View style={{ gap: t.spacing.md }}>
        <AppText variant="heading">Ana renk</AppText>
        <ColorPicker label="Ana renk" value={primary} onChange={setPrimary} error={errors.primary} />
      </View>
      <View style={{ gap: t.spacing.md }}>
        <AppText variant="heading">Vurgu rengi</AppText>
        <ColorPicker label="Vurgu rengi" value={secondary} onChange={setSecondary} error={errors.secondary} />
      </View>

      <View style={{ gap: t.spacing.md }}>
        <AppText variant="heading">Yazı stili</AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.sm + 2 }} accessibilityRole="radiogroup">
          {FONT_STYLES.map((f) => {
            const selected = f.id === fontStyle;
            return (
              <Pressable
                key={f.id}
                onPress={() => setFontStyle(f.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${f.name}: ${f.description}`}
                style={{
                  flex: 1,
                  padding: t.spacing.md,
                  gap: t.spacing.xs,
                  borderRadius: t.radius.md,
                  backgroundColor: t.colors.surface,
                  borderWidth: selected ? 2 : StyleSheet.hairlineWidth * 2,
                  borderColor: selected ? t.colors.primary : t.colors.borderStrong,
                  minHeight: 96,
                }}
              >
                <AppText style={{ fontFamily: f.family, fontSize: 24, lineHeight: 30, color: t.colors.text, textTransform: f.transform }}>
                  Aa
                </AppText>
                <AppText variant="label">{f.name}</AppText>
                <AppText variant="caption" color="textSecondary">
                  {f.description}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SectionScaffold>
  );
}
