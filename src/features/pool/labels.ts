import type { PoolItem } from '@/db/poolRepository';

export const STYLE_LABELS = ['Fotoğraf gerçekçi', 'Sade çizim', 'Yumuşak 3D'];

export function itemSourceLabel(i: PoolItem): string {
  if (i.source === 'album') return `Albümünüzden · ${i.providerName ?? ''}`.trim();
  if (i.source === 'external' && i.kind === 'video' && i.providerName === 'Animasyon') return 'Animasyon · görselden, uygulamada üretildi';
  if (i.source === 'external') return i.kind === 'video' ? 'Hazır video' : 'Dışarıdan eklendi';
  if (i.source === 'gallery') return `Galeriden${i.providerName ? ` · ${i.providerName}` : ''}`;
  if (i.source === 'stock') return `${i.providerName ?? 'Stok'}${i.author ? ` · Fotoğraf: ${i.author}` : ''}`;
  const style = i.style !== null ? STYLE_LABELS[i.style] : null;
  return `${i.providerName ?? 'Yapay zekâ'}${style ? ` · ${style}` : ''}`;
}

/** Çip etiketi: "9 Ara · Yerli Malı Haftası" (uzunsa kısaltılır). */
export function chipLabel(dateShort: string, name: string): string {
  const short = name.replace(/^Sigorta Sözlüğü · /, 'Sözlük · ');
  const n = short.length > 22 ? `${short.slice(0, 21).trimEnd()}…` : short;
  return `${dateShort} · ${n}`;
}
