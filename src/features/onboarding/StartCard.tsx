import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, IconButton } from '@/components';
import { usePoolEngine, usePoolState } from '@/features/pool/PoolContext';
import { progressText, showStartCard, type StartStep } from '@/lib/onboarding';
import { useTheme } from '@/theme';
import { dismissStart, loadStartSteps } from './startService';

/** Takvim'in üstünde: ilk kullanımda yapılacaklar ve örnek paylaşımlar. Hepsi bitince ya da kapatılınca görünmez. */
export function StartCard() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const es = usePoolState();
  const [steps, setSteps] = useState<StartStep[] | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useFocusEffect(
    useCallback(() => {
      loadStartSteps(db, es.auto).then((r) => {
        setSteps(r.steps);
        setDismissed(r.dismissed);
      });
    }, [db, es.auto, es.version]),
  );

  if (!steps || !showStartCard(steps, dismissed)) return null;
  const next = steps.find((s) => !s.done);

  const open = (s: StartStep) => {
    if (s.id === 'uretim') engine.start();
    else router.push(s.route as Href);
  };

  return (
    <Card style={{ gap: t.spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.sm }}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="heading">Başlangıç</AppText>
          <AppText variant="caption" color="textSecondary">
            {progressText(steps)}
          </AppText>
        </View>
        <IconButton
          icon="close"
          label="Başlangıç kartını kapat"
          size={32}
          onPress={async () => {
            setDismissed(true);
            await dismissStart(db);
          }}
        />
      </View>
      <View style={{ gap: 2 }}>
        {steps.map((s) => (
          <Pressable
            key={s.id}
            onPress={() => open(s)}
            disabled={s.done}
            accessibilityRole="button"
            accessibilityState={{ checked: s.done }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, paddingVertical: t.spacing.sm, opacity: pressed ? 0.6 : 1 })}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: s.done ? t.colors.success : 'transparent',
                borderWidth: s.done ? 0 : 2,
                borderColor: s.id === next?.id ? t.colors.primary : t.colors.border,
              }}
            >
              {s.done ? <Icon name="check" size={14} color="#FFFFFF" strokeWidth={3} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="label" color={s.done ? 'textSecondary' : 'text'} style={s.done ? { textDecorationLine: 'line-through' } : undefined}>
                {s.title}
              </AppText>
              {s.id === next?.id ? (
                <AppText variant="caption" color="textSecondary">
                  {s.hint}
                </AppText>
              ) : null}
            </View>
            {!s.done ? <Icon name="chevronRight" size={16} color={t.colors.textSecondary} /> : null}
          </Pressable>
        ))}
      </View>
      <Button title="Örnek paylaşımları gör" icon="image" variant="secondary" size="small" onPress={() => router.push('/ornekler')} />
    </Card>
  );
}
