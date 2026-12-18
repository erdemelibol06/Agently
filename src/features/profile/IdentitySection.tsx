import { polishedLogoCopy } from './polishLogoFile';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, SwitchRow, TextField } from '@/components';
import { getCaptionContactEnabled, setCaptionContactEnabled } from '@/features/content/captionContact';
import { contactLines } from '@/lib/caption';
import { getProfile, updateProfile } from '@/db/repositories';
import { deleteMedia, mediaUri, pickLogo } from '@/lib/media';
import * as v from '@/lib/validation';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

export function IdentitySection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [website, setWebsite] = useState('');
  const [logo, setLogo] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);
  const [contactOn, setContactOn] = useState(true);

  useEffect(() => {
    getCaptionContactEnabled(db).then(setContactOn).catch(() => {});
    getProfile(db).then((p) => {
      setTitle(p.title);
      setPhone(p.phone);
      setAddress(p.address);
      setWebsite(p.website);
      setLogo(p.logoFile);
      setLoaded(true);
    });
  }, [db]);

  const chooseLogo = async () => {
    const res = await pickLogo();
    if (res.status === 'denied') {
      Alert.alert('İzin gerekli', 'Logo seçmek için Ayarlar > Agently bölümünden fotoğraflara erişim izni verin.');
      return;
    }
    if (res.status !== 'ok') return;
    const previous = logo;
    const picked = res.fileNames[0];
    // Kirli beyazlar ve çerçeve dışındaki köşe beyazları temizlenir.
    const polished = await polishedLogoCopy(picked).catch(() => null);
    if (polished) deleteMedia(picked);
    const next = polished ?? picked;
    setLogo(next);
    await updateProfile(db, { logoFile: next });
    deleteMedia(previous);
  };

  const removeLogo = async () => {
    const previous = logo;
    setLogo(null);
    await updateProfile(db, { logoFile: null });
    deleteMedia(previous);
  };

  const submit = async () => {
    const e = {
      title: v.required(title, 'Acente unvanı'),
      phone: v.phone(phone),
      website: v.website(website),
    };
    setErrors(e);
    if (Object.values(e).some(Boolean)) return false;
    setSaving(true);
    try {
      await updateProfile(db, {
        title: title.trim(),
        phone: phone.trim(),
        address: address.trim(),
        website: website.trim(),
      });
      return true;
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) return null;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Acente bilgileri"
      subtitle="Görsellerde ve videolarda kullanılacak kurumsal bilgiler."
      onSubmit={submit}
      saving={saving}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.lg }}>
        <Pressable
          onPress={chooseLogo}
          accessibilityRole="button"
          accessibilityLabel={logo ? 'Logoyu değiştir' : 'Logo seç'}
          style={{
            width: 96,
            height: 96,
            borderRadius: t.radius.lg,
            backgroundColor: t.colors.surface,
            borderWidth: logo ? 1 : 1.5,
            borderStyle: logo ? 'solid' : 'dashed',
            borderColor: t.colors.borderStrong,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {logo ? (
            <Image source={{ uri: mediaUri(logo) }} style={{ width: '86%', height: '86%' }} contentFit="contain" transition={150} />
          ) : (
            <Icon name="image" size={28} color={t.colors.textTertiary} />
          )}
        </Pressable>
        <View style={{ flex: 1, gap: t.spacing.sm, alignItems: 'flex-start' }}>
          <AppText variant="bodyStrong">Acente logosu</AppText>
          <AppText variant="caption" color="textSecondary">
            Şeffaf arka planlı PNG en iyi sonucu verir.
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
            <Button title={logo ? 'Değiştir' : 'Logo seç'} size="small" variant="secondary" onPress={chooseLogo} />
            {logo ? <Button title="Kaldır" size="small" variant="ghost" onPress={removeLogo} /> : null}
          </View>
        </View>
      </View>

      <TextField
        label="Acente unvanı"
        required
        value={title}
        onChangeText={setTitle}
        placeholder="Ör. Örnek Sigorta Aracılık Hizmetleri"
        autoCapitalize="words"
        error={errors.title}
        returnKeyType="next"
      />
      <TextField
        label="Telefon"
        required
        value={phone}
        onChangeText={setPhone}
        placeholder="0312 000 00 00"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        error={errors.phone}
      />
      <TextField
        label="Adres"
        value={address}
        onChangeText={setAddress}
        placeholder="Mahalle, cadde, no, ilçe / il"
        multiline
      />
      <TextField
        label="Web sitesi"
        value={website}
        onChangeText={setWebsite}
        placeholder="www.ornek.com.tr"
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        error={errors.website}
      />
      <Card padded={false} style={{ overflow: 'hidden' }}>
        <SwitchRow
          title="Metinlerin altına ekle"
          subtitle="WhatsApp numarası ve web sitesi"
          value={contactOn}
          onValueChange={(on) => {
            setContactOn(on);
            setCaptionContactEnabled(db, on).catch(() => {});
          }}
          last
        />
      </Card>
      {contactOn && contactLines({ phone, website }, '') ? (
        <AppText variant="caption" color="textSecondary">
          {`Tüm paylaşım metinlerinin altına eklenir (Facebook, Instagram, LinkedIn, kopyala/paylaş):\n\n${contactLines({ phone, website }, '')}`}
        </AppText>
      ) : null}
    </SectionScaffold>
  );
}
