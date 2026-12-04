import React from 'react';
import { View } from 'react-native';
import { AppText } from '@/components';
import type { Attempt } from '@/lib/ai/chain';
import { ERROR_LABELS } from '@/lib/ai/types';
import { useTheme } from '@/theme';

const SKIP_LABEL: Record<string, string> = {
  'not-configured': 'anahtar yok, atlandı',
  quota: 'kota dolu, atlandı',
};

/** Zincirde hangi hizmetin denendiğini gösterir. */
export function AttemptList({ attempts }: { attempts: Attempt[] }) {
  const t = useTheme();
  if (attempts.length === 0) return null;
  return (
    <View style={{ gap: 4 }}>
      {attempts.map((a, i) => {
        const text =
          a.outcome === 'success'
            ? 'başarılı'
            : a.outcome === 'skipped'
              ? (SKIP_LABEL[a.reason ?? ''] ?? 'atlandı')
              : `${ERROR_LABELS[a.reason ?? 'server']}${a.message ? ` — ${a.message}` : ''}`;
        const color = a.outcome === 'success' ? 'success' : a.outcome === 'failed' ? 'danger' : 'textSecondary';
        return (
          <AppText key={i} variant="caption" color={color} numberOfLines={3}>
            {`${i + 1}. ${a.candidate.providerName}: ${text}`}
          </AppText>
        );
      })}
    </View>
  );
}

export function chainFailureText(reason: 'no-provider' | 'all-exhausted' | 'all-failed'): string {
  if (reason === 'no-provider') return 'Açık ve anahtarı girilmiş bir hizmet yok.';
  if (reason === 'all-exhausted') return 'Tüm hizmetlerin bugünkü kotası dolmuş.';
  return 'Denenen hizmetlerin hiçbiri yanıt veremedi.';
}
