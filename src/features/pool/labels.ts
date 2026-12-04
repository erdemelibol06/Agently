import type { PoolItem } from '@/db/poolRepository';

export const STYLE_LABELS = ['Fotoğraf gerçekçi', 'Sade çizim', 'Yumuşak 3D'];

export function itemSourceLabel(i: PoolItem): string {
  if (i.source === 'external') return 'Dışarıdan eklendi';
  if (i.source === 'stock') return `${i.providerName ?? 'Stok'}${i.author ? ` · Fotoğraf: ${i.author}` : ''}`;
  const style = i.style !== null ? STYLE_LABELS[i.style] : null;
  return `${i.providerName ?? 'Yapay zekâ'}${style ? ` · ${style}` : ''}`;
}

/** Çip etiketi: "9 Ara · Yerli Malı Haftası" (uzunsa kısaltılır). */
export function chipLabel(dateShort: string, name: string): string {
  const n = name.length > 22 ? `${name.slice(0, 21).trimEnd()}…` : name;
  return `${dateShort} · ${n}`;
}
