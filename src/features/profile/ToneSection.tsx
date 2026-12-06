import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card } from '@/components';
import { loadTextTone, saveTextTone } from '@/features/content/contentService';
import { TONE_OPTIONS, type TextTone } from '@/lib/ai/tone';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

/** Paylaşım metinlerinin üslubu: dengeli, resmî, samimi ya da kısa ve net. */
export function ToneSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [tone, setTone] = useState<TextTone | null>(null);

  useEffect(() => {
    loadTextTone(db).then(setTone);
  }, [db]);

  if (!tone) return null;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Metin tonu"
      subtitle="Yapay zekânın yazdığı paylaşım metinleri bu üslupla hazırlanır. Anma ve dini günlerde her tonda ağırbaşlı bir dil korunur."
      onSubmit={async () => {
        await saveTextTone(db, tone);
        return true;
      }}
    >
      <View style={{ gap: t.spacing.sm }}>
        {TONE_OPTIONS.map((o) => {
          const on = o.value === tone;
          return (
            <Pressable key={o.value} onPress={() => setTone(o.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Card style={{ gap: t.spacing.xs, borderWidth: 2, borderColor: on ? t.colors.primary : 'transparent' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                  <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? t.colors.primary : t.colors.border, alignItems: 'center', justifyContent: 'center' }}>
                    {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.colors.primary }} /> : null}
                  </View>
                  <AppText variant="heading">{o.label}</AppText>
                </View>
                <AppText variant="caption" color="textSecondary">
                  {o.description}
                </AppText>
                <AppText variant="caption" style={{ fontStyle: 'italic' }}>
                  Örnek: “{o.sample}”
                </AppText>
              </Card>
            </Pressable>
          );
        })}
      </View>
      <AppText variant="caption" color="textSecondary">
        Ton yalnızca bundan sonra yazılan metinleri etkiler. Hazır metinleri Havuz'da "Metni Yenile" ile yeni tonda yazdırabilirsiniz. "En ucuz", "garanti" gibi ifadeler hiçbir tonda kullanılmaz.
      </AppText>
    </SectionScaffold>
  );
}
