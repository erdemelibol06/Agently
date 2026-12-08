import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, type BadgeTone } from '@/components';
import { formulaName, type HookMode, type HookTopic, type ScoredHook } from '@/lib/ai/hooks';
import { useTheme } from '@/theme';
import { suggestHooks } from './hookService';

const toneOf = (s: number): BadgeTone => (s >= 75 ? 'success' : s >= 55 ? 'warning' : 'danger');

/** "Kanca önerileri": 3 puanlı aday gösterilir, kullanıcı birini seçer. */
export function HookPicker({ src, mode, onPick, current }: { src: HookTopic; mode: HookMode; onPick: (text: string) => void | Promise<void>; current?: string }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<ScoredHook[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);

  const load = async () => {
    setBusy(true);
    try {
      const r = await suggestHooks(db, src, mode);
      setList(r.hooks);
      setNotice(r.ai ? null : r.notice ? `Yapay zekâya ulaşılamadı (${r.notice}); hazır kalıplar gösteriliyor.` : 'Hazır kalıplar gösteriliyor.');
    } finally {
      setBusy(false);
    }
  };

  if (!list) {
    return (
      <Button
        title={busy ? 'Kancalar yazılıyor…' : mode === 'video' ? 'Açılış için 3 kanca öner' : 'İlk cümle için 3 kanca öner'}
        icon="sparkle"
        variant="secondary"
        size="small"
        loading={busy}
        onPress={load}
        style={{ alignSelf: 'flex-start' }}
      />
    );
  }

  return (
    <View style={{ gap: t.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
        <AppText variant="label" style={{ flex: 1 }}>
          {mode === 'video' ? 'Açılış kancası seçin' : 'İlk cümle (kanca) seçin'}
        </AppText>
        {busy ? <ActivityIndicator color={t.colors.textSecondary} /> : <Button title="Yeniden yaz" variant="ghost" size="small" icon="refresh" onPress={load} />}
        <Button title="Kapat" variant="ghost" size="small" onPress={() => setList(null)} />
      </View>
      {notice ? (
        <AppText variant="caption" color="warning">
          {notice}
        </AppText>
      ) : null}
      {list.map((h) => {
        const on = current?.trim() === h.text;
        return (
          <View key={h.text} style={{ gap: t.spacing.xs, padding: t.spacing.md, borderRadius: t.radius.md, borderWidth: 1, borderColor: on ? t.colors.primary : t.colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <Badge label={`${h.score} puan`} tone={toneOf(h.score)} />
              {formulaName(h.formula) ? (
                <AppText variant="caption" color="textSecondary">
                  {formulaName(h.formula)}
                </AppText>
              ) : null}
            </View>
            <AppText variant="bodyStrong">{h.text}</AppText>
            <AppText variant="caption" color="textSecondary">
              {h.notes.join(' · ')}
            </AppText>
            <Button
              title={on ? 'Seçildi' : 'Bunu kullan'}
              size="small"
              icon={on ? 'check' : undefined}
              disabled={on}
              loading={picking === h.text}
              onPress={async () => {
                setPicking(h.text);
                try {
                  await onPick(h.text);
                } finally {
                  setPicking(null);
                }
              }}
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        );
      })}
      <AppText variant="caption" color="textTertiary">
        Puan; uzunluk, merak, konunun açıkça söylenmesi, somutluk ve selamlama/kalıp ifade olmamasına göre verilir. Yasaklı ifade içeren kanca gösterilmez.
      </AppText>
    </View>
  );
}
