import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, EmptyState, Screen, TextField } from '@/components';
import { getHandle, setHandle } from '@/features/social/accountsService';
import { MetaConnect } from '@/features/social/MetaConnect';
import { LinkedInConnect, TikTokGuide, XConnect } from '@/features/social/OtherConnect';
import { isPlatformId, PLATFORMS, type PlatformId } from '@/lib/social/platforms';
import { useTheme } from '@/theme';

/** Bir sosyal medya hesabı: hesap adresi, bağlantı ve adım adım kurulum. */
export default function SocialPlatformScreen() {
  const { platform } = useLocalSearchParams<{ platform: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const id: PlatformId | null = isPlatformId(platform) ? platform : null;
  const info = PLATFORMS.find((p) => p.id === id);
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    getHandle(db, id).then((v) => {
      setSaved(v);
      setDraft(v);
    });
  }, [db, id]);

  if (!id || !info) {
    return (
      <Screen hasNativeHeader>
        <EmptyState icon="share" title="Platform bulunamadı" message="Sosyal medya hesapları listesine dönün." />
      </Screen>
    );
  }

  const dirty = saved !== null && draft.trim() !== saved;

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen title={info.label} subtitle="Hesap ve paylaşım bağlantısı" hasNativeHeader>
        <View style={{ gap: t.spacing.lg }}>
          <Card style={{ gap: t.spacing.sm }}>
            <TextField label={info.hint} value={draft} onChangeText={setDraft} placeholder={info.placeholder} autoCapitalize="none" autoCorrect={false} />
            {dirty ? (
              <Button
                title="Kaydet"
                size="small"
                loading={busy}
                onPress={async () => {
                  setBusy(true);
                  try {
                    const v = await setHandle(db, id, draft);
                    setSaved(v);
                    setDraft(v);
                  } finally {
                    setBusy(false);
                  }
                }}
                style={{ alignSelf: 'flex-start' }}
              />
            ) : (
              <AppText variant="caption" color="textTertiary">
                Boş bırakırsanız bu hesap listede görünmez.
              </AppText>
            )}
          </Card>

          {id === 'facebook' || id === 'instagram' ? <MetaConnect focus={id} /> : id === 'x' ? <XConnect /> : id === 'linkedin' ? <LinkedInConnect /> : <TikTokGuide />}
        </View>
      </Screen>
    </>
  );
}
