import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, TextField } from '@/components';
import { SETTINGS, setSetting } from '@/db/repositories';
import { AI_PROVIDERS, getConfiguredProviderIds, setApiKey } from '@/lib/secrets';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

export function AiSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [configured, setConfigured] = useState<string[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getConfiguredProviderIds().then(setConfigured);
  }, []);

  const removeKey = async (id: string) => {
    await setApiKey(id, '');
    setConfigured((prev) => (prev ?? []).filter((x) => x !== id));
  };

  const submit = async () => {
    setSaving(true);
    try {
      for (const [id, value] of Object.entries(drafts)) {
        if (value.trim()) await setApiKey(id, value);
      }
      await setSetting(db, SETTINGS.aiUseFreeModels, 'true');
      return true;
    } finally {
      setSaving(false);
    }
  };

  if (!configured) return null;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Yapay zekâ modelleri"
      subtitle="Uygulama ücretsiz modellerle çalışır. İsterseniz kendi anahtarlarınızı ekleyebilirsiniz."
      onSubmit={submit}
      saving={saving}
      submitLabel={chrome.mode === 'setup' ? (Object.values(drafts).some((d) => d.trim()) ? 'Kaydet ve devam' : 'Ücretsizle devam et') : undefined}
    >
      <Card style={{ flexDirection: 'row', gap: t.spacing.md }}>
        <Icon name="sparkle" size={22} color={t.colors.primary} />
        <View style={{ flex: 1, gap: t.spacing.xs }}>
          <AppText variant="bodyStrong">Ücretsiz modeller varsayılan</AppText>
          <AppText variant="caption" color="textSecondary">
            Kotası dolan modelden sıradakine geçilir. Kalan hak ana ekranda görünür. Model listesi ve kotalar sonraki adımda eklenecek.
          </AppText>
        </View>
      </Card>

      <AppText variant="overline" color="textSecondary">
        API anahtarları (isteğe bağlı)
      </AppText>
      {AI_PROVIDERS.map((p) => {
        const has = configured.includes(p.id);
        return (
          <View key={p.id} style={{ gap: t.spacing.sm }}>
            <TextField
              label={p.name}
              value={drafts[p.id] ?? ''}
              onChangeText={(text) => setDrafts((prev) => ({ ...prev, [p.id]: text }))}
              placeholder={has ? 'Kayıtlı anahtar var · değiştirmek için yazın' : 'Anahtarı yapıştırın'}
              hint={p.keyHint}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="none"
            />
            {has ? (
              <View style={{ alignSelf: 'flex-start' }}>
                <Button title="Kayıtlı anahtarı sil" size="small" variant="danger" onPress={() => removeKey(p.id)} />
              </View>
            ) : null}
          </View>
        );
      })}

      <AppText variant="caption" color="textSecondary">
        Anahtarlar iPhone'un güvenli anahtar deposunda saklanır, yalnızca bu telefonda kalır ve hiçbir zaman müşteri bilgisiyle birlikte gönderilmez.
      </AppText>
    </SectionScaffold>
  );
}
