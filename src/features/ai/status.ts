import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import type { BadgeTone } from '@/components';
import type { ModelKind } from '@/lib/ai/types';
import { loadAiState, type AiState, type ProviderStatus } from './aiService';

export function useAiState(): { state: AiState | null; reload: () => Promise<void> } {
  const db = useSQLiteContext();
  const [state, setState] = useState<AiState | null>(null);
  const reload = useCallback(async () => {
    setState(await loadAiState(db));
  }, [db]);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  return { state, reload };
}

export function statusBadge(s: ProviderStatus, kind?: ModelKind): { label: string; tone: BadgeTone } {
  if (!s.enabled) return { label: 'Kapalı', tone: 'neutral' };
  if (!s.configured) return { label: 'Anahtar yok', tone: 'warning' };
  const models = kind ? s.models.filter((m) => m.model.kind === kind) : s.models;
  if (models.some((m) => m.lastError?.startsWith('auth'))) return { label: 'Anahtar geçersiz', tone: 'danger' };
  if (models.length > 0 && models.every((m) => m.availability.status !== 'ok')) return { label: 'Kota doldu', tone: 'warning' };
  return { label: 'Hazır', tone: 'success' };
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (sameDay) return `bugün ${hm}`;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return `yarın ${hm}`;
  return `${d.getDate()}.${d.getMonth() + 1} ${hm}`;
}

export function usageLine(s: ProviderStatus, kind: ModelKind): string {
  const m = s.models.find((x) => x.model.kind === kind);
  if (!m) return '';
  const a = m.availability;
  if (a.status !== 'ok') return `Kota doldu · yenilenme ${formatTime(a.until)}`;
  if (a.limit !== null) return `Bugün ${a.used} / ${a.limit} kullanıldı`;
  return a.used > 0 ? `Bugün ${a.used} kullanım` : 'Bugün kullanılmadı';
}

export const CATEGORY_NOTE: Record<string, string> = {
  text: 'Metin',
  image: 'Yapay zekâ görseli',
  'text-image': 'Metin ve görsel',
  stock: 'Stok fotoğraf',
};
