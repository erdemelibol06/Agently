import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, IconButton, TextField } from '@/components';
import { getBranches, replaceBranches, type Branch } from '@/db/repositories';
import * as v from '@/lib/validation';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

type BranchDraft = Branch & { key: string };
let keySeq = 0;
const newKey = () => `b${++keySeq}`;

export function BranchesSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [loaded, setLoaded] = useState(false);
  const [items, setItems] = useState<BranchDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, { name?: string | null; phone?: string | null }>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getBranches(db).then((rows) => {
      setItems(rows.map((r) => ({ ...r, key: newKey() })));
      setLoaded(true);
    });
  }, [db]);

  const update = (key: string, patch: Partial<Branch>) =>
    setItems((prev) => prev.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  const submit = async () => {
    const e: typeof errors = {};
    for (const b of items) {
      const nameErr = v.required(b.name, 'Şube adı');
      const phoneErr = v.phone(b.phone, { optional: true });
      if (nameErr || phoneErr) e[b.key] = { name: nameErr, phone: phoneErr };
    }
    setErrors(e);
    if (Object.keys(e).length > 0) return false;
    setSaving(true);
    try {
      await replaceBranches(
        db,
        items.map((b) => ({ name: b.name.trim(), phone: b.phone.trim(), address: b.address.trim() })),
      );
      return true;
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) return null;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Şubeler"
      subtitle="Şubeniz yoksa bu adımı boş bırakıp devam edebilirsiniz."
      onSubmit={submit}
      saving={saving}
    >
      {items.length === 0 ? (
        <Card>
          <AppText color="textSecondary">Henüz şube eklenmedi.</AppText>
        </Card>
      ) : null}

      {items.map((b, i) => (
        <Card key={b.key} style={{ gap: t.spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText variant="overline" color="textSecondary">
              Şube {i + 1}
            </AppText>
            <IconButton
              icon="trash"
              label={`Şube ${i + 1} kaldır`}
              tone="danger"
              size={36}
              onPress={() => setItems((prev) => prev.filter((x) => x.key !== b.key))}
            />
          </View>
          <TextField
            label="Şube adı"
            required
            value={b.name}
            onChangeText={(name) => update(b.key, { name })}
            placeholder="Ör. Etimesgut Şubesi"
            error={errors[b.key]?.name}
          />
          <TextField
            label="Telefon"
            value={b.phone}
            onChangeText={(phone) => update(b.key, { phone })}
            keyboardType="phone-pad"
            placeholder="0312 000 00 00"
            error={errors[b.key]?.phone}
          />
          <TextField label="Adres" value={b.address} onChangeText={(address) => update(b.key, { address })} multiline />
        </Card>
      ))}

      <Button
        title="Şube ekle"
        icon="plus"
        variant="secondary"
        onPress={() => setItems((prev) => [...prev, { key: newKey(), name: '', phone: '', address: '' }])}
      />
    </SectionScaffold>
  );
}
