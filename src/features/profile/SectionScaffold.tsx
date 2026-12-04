import React from 'react';
import { View } from 'react-native';
import { AppText, Button, Screen } from '@/components';
import { useTheme } from '@/theme';

/**
 * Profil bölümleri hem kurulum sihirbazında hem Ayarlar'da aynı formla açılır.
 * Fark yalnızca başlık alanı ve alt düğmelerdedir.
 */
export interface SectionChrome {
  mode: 'setup' | 'settings';
  /** Sihirbazda başlığın üstünde görünen ilerleme alanı. */
  headerTop?: React.ReactNode;
  eyebrow?: string;
  onBack?: () => void;
  /** Kaydetme başarılı olunca çağrılır. */
  onDone: () => void;
  isLast?: boolean;
}

export interface SectionProps {
  chrome: SectionChrome;
}

interface ScaffoldProps {
  chrome: SectionChrome;
  title: string;
  subtitle?: string;
  saving?: boolean;
  /** Kaydet / Devam düğmesine basılınca çalışır; false dönerse ilerlemez. */
  onSubmit: () => Promise<boolean> | boolean;
  submitLabel?: string;
  children: React.ReactNode;
}

export function SectionScaffold({ chrome, title, subtitle, saving, onSubmit, submitLabel, children }: ScaffoldProps) {
  const t = useTheme();
  const isSetup = chrome.mode === 'setup';
  const label = submitLabel ?? (isSetup ? (chrome.isLast ? 'Kurulumu bitir' : 'Devam') : 'Kaydet');

  const submit = async () => {
    const ok = await onSubmit();
    if (ok) chrome.onDone();
  };

  return (
    <Screen
      title={isSetup ? title : undefined}
      subtitle={isSetup ? subtitle : undefined}
      eyebrow={chrome.eyebrow}
      headerTop={chrome.headerTop}
      hasNativeHeader={!isSetup}
      footer={
        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          {isSetup && chrome.onBack ? <Button title="Geri" variant="secondary" onPress={chrome.onBack} /> : null}
          <Button title={label} onPress={submit} loading={saving} flex />
        </View>
      }
    >
      {!isSetup && subtitle ? (
        <AppText color="textSecondary" style={{ marginBottom: t.spacing.xl }}>
          {subtitle}
        </AppText>
      ) : null}
      <View style={{ gap: t.spacing.xl }}>{children}</View>
    </Screen>
  );
}
