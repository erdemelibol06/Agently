import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, ListRow, Screen } from '@/components';
import { getSocialAccounts, type SocialAccount } from '@/db/repositories';
import { getLinkedInConnection, getXConnection, type Connection } from '@/features/social/accountsService';
import { getMetaConfig } from '@/features/social/metaService';
import type { MetaConfig } from '@/lib/social/meta';
import { daysLeft, LINKEDIN_TOKEN_DAYS, PLATFORMS, type PlatformId } from '@/lib/social/platforms';
import { useTheme } from '@/theme';

/** Sosyal medya hesapları: her platformun hesap adresi ve bağlantısı ayrı ekranda. */
export default function SocialAccountsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [meta, setMeta] = useState<MetaConfig | null>(null);
  const [x, setX] = useState<Connection | null>(null);
  const [li, setLi] = useState<Connection | null>(null);

  useFocusEffect(
    useCallback(() => {
      Promise.all([getSocialAccounts(db), getMetaConfig(db).catch(() => null), getXConnection(db), getLinkedInConnection(db)]).then(([a, m, xc, lc]) => {
        setAccounts(a);
        setMeta(m);
        setX(xc);
        setLi(lc);
      });
    }, [db]),
  );

  const handle = (id: PlatformId) => accounts.find((a) => a.platform === id)?.value ?? '';
  const status = (id: PlatformId): string => {
    switch (id) {
      case 'facebook':
        return meta ? `${meta.pageName || 'Sayfa'} · bağlı${meta.autoFacebook ? ', kendiliğinden yayın' : ''}` : 'Bağlı değil';
      case 'instagram':
        return meta?.igId ? `@${meta.igUsername ?? ''} · bağlı${meta.autoInstagram ? ', tek dokunuşla yayın' : ''}` : meta ? 'Facebook bağlı; Instagram hesabı bulunamadı' : 'Bağlı değil';
      case 'x':
        return x ? `${x.name} · bağlı` : 'Bağlı değil';
      case 'linkedin': {
        if (!li) return 'Bağlı değil';
        const left = daysLeft(li.connectedAt, LINKEDIN_TOKEN_DAYS, new Date());
        return left < 0 ? `${li.name} · anahtarın süresi doldu` : `${li.name} · bağlı (${left} gün)`;
      }
      case 'tiktok':
        return 'TikTok uygulamasıyla paylaşım';
    }
  };
  const others = accounts.filter((a) => a.platform === 'youtube' || a.platform === 'other');

  return (
    <Screen title="Sosyal medya hesapları" subtitle="Hesap adresleri ve paylaşım bağlantıları" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card padded={false} style={{ overflow: 'hidden' }}>
          {PLATFORMS.map((p, i) => (
            <ListRow
              key={p.id}
              icon="share"
              title={p.label}
              subtitle={[handle(p.id), status(p.id)].filter(Boolean).join(' · ')}
              onPress={() => router.push({ pathname: '/sosyal/[platform]', params: { platform: p.id } })}
              last={i === PLATFORMS.length - 1}
            />
          ))}
        </Card>
        <AppText variant="caption" color="textSecondary">
          Her platforma dokunup hesap adresinizi yazabilir ve bağlantıyı adım adım kurabilirsiniz. Anahtarlar yalnızca bu iPhone'un güvenli deposunda (Keychain) tutulur; arada sunucu yoktur.
        </AppText>
        {others.length > 0 ? (
          <AppText variant="caption" color="textTertiary">
            Kayıtlı diğer hesaplar: {others.map((o) => `${o.label}: ${o.value}`).join(' · ')}
          </AppText>
        ) : null}
      </View>
    </Screen>
  );
}
