import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, IconButton, TextField } from '@/components';
import { getSocialAccounts, replaceSocialAccounts, type SocialAccount, type SocialPlatform } from '@/db/repositories';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

const FIXED: { platform: Exclude<SocialPlatform, 'other'>; label: string; placeholder: string }[] = [
  { platform: 'instagram', label: 'Instagram', placeholder: '@kullaniciadi' },
  { platform: 'facebook', label: 'Facebook', placeholder: 'facebook.com/sayfaniz' },
  { platform: 'x', label: 'X (Twitter)', placeholder: '@kullaniciadi' },
  { platform: 'linkedin', label: 'LinkedIn', placeholder: 'linkedin.com/company/...' },
  { platform: 'youtube', label: 'YouTube', placeholder: 'youtube.com/@kanaliniz' },
];

interface OtherDraft {
  key: string;
  label: string;
  value: string;
}
let seq = 0;

export function SocialSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [loaded, setLoaded] = useState(false);
  const [fixed, setFixed] = useState<Record<string, string>>({});
  const [others, setOthers] = useState<OtherDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSocialAccounts(db).then((rows) => {
      const f: Record<string, string> = {};
      const o: OtherDraft[] = [];
      for (const r of rows) {
        if (r.platform === 'other') o.push({ key: `o${++seq}`, label: r.label, value: r.value });
        else f[r.platform] = r.value;
      }
      setFixed(f);
      setOthers(o);
      setLoaded(true);
    });
  }, [db]);

  const submit = async () => {
    const e: Record<string, string | null> = {};
    for (const o of others) {
      if (o.value.trim() && !o.label.trim()) e[o.key] = 'Platform adını yazın.';
    }
    setErrors(e);
    if (Object.values(e).some(Boolean)) return false;

    const accounts: SocialAccount[] = [];
    for (const f of FIXED) {
      const value = (fixed[f.platform] ?? '').trim();
      if (value) accounts.push({ platform: f.platform, label: f.label, value });
    }
    for (const o of others) {
      if (o.value.trim()) accounts.push({ platform: 'other', label: o.label.trim(), value: o.value.trim() });
    }
    setSaving(true);
    try {
      await replaceSocialAccounts(db, accounts);
      return true;
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) return null;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Sosyal medya"
      subtitle="Kullandığınız hesapları girin; boş bıraktıklarınız görsellerde yer almaz."
      onSubmit={submit}
      saving={saving}
    >
      {FIXED.map((f) => (
        <TextField
          key={f.platform}
          label={f.label}
          value={fixed[f.platform] ?? ''}
          onChangeText={(text) => setFixed((prev) => ({ ...prev, [f.platform]: text }))}
          placeholder={f.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
        />
      ))}

      {others.length > 0 ? (
        <AppText variant="overline" color="textSecondary">
          Diğer hesaplar
        </AppText>
      ) : null}
      {others.map((o) => (
        <Card key={o.key} style={{ gap: t.spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: t.spacing.md }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Platform"
                value={o.label}
                onChangeText={(label) => setOthers((prev) => prev.map((x) => (x.key === o.key ? { ...x, label } : x)))}
                placeholder="Ör. TikTok"
                error={errors[o.key]}
              />
            </View>
            {!errors[o.key] ? (
              <IconButton
                icon="trash"
                label="Hesabı kaldır"
                tone="danger"
                onPress={() => setOthers((prev) => prev.filter((x) => x.key !== o.key))}
              />
            ) : null}
          </View>
          <TextField
            label="Hesap"
            value={o.value}
            onChangeText={(value) => setOthers((prev) => prev.map((x) => (x.key === o.key ? { ...x, value } : x)))}
            placeholder="@kullaniciadi veya adres"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Card>
      ))}
      <Button
        title="Başka hesap ekle"
        icon="plus"
        variant="secondary"
        onPress={() => setOthers((prev) => [...prev, { key: `o${++seq}`, label: '', value: '' }])}
      />
    </SectionScaffold>
  );
}
