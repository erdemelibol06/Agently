/**
 * Paylaşım kanalları: her içerik için Facebook ve Instagram'da ayrı ayrı "gönderi" ve "hikâye".
 * Varsayılan dördü de açık; kullanıcı Havuz'da ya da paylaşım ekranında kaldırabilir. Saklama biçimi
 * "fb,fbs,ig,igs" gibi virgülle ayrılmış kısa adlar; boş (NULL) = varsayılan (hepsi açık).
 */
export interface Channels {
  fbFeed: boolean;
  fbStory: boolean;
  igFeed: boolean;
  igStory: boolean;
}

export const ALL_CHANNELS: Channels = { fbFeed: true, fbStory: true, igFeed: true, igStory: true };

const KEYS: [keyof Channels, string][] = [
  ['fbFeed', 'fb'],
  ['fbStory', 'fbs'],
  ['igFeed', 'ig'],
  ['igStory', 'igs'],
];

export function parseChannels(raw: string | null | undefined): Channels {
  if (raw == null) return { ...ALL_CHANNELS };
  const set = new Set(raw.split(',').map((s) => s.trim()).filter(Boolean));
  const out = { ...ALL_CHANNELS };
  for (const [k, short] of KEYS) out[k] = set.has(short);
  return out;
}

/** Hepsi açıksa null (varsayılan) saklanır. */
export function serializeChannels(c: Channels): string | null {
  if (KEYS.every(([k]) => c[k])) return null;
  return KEYS.filter(([k]) => c[k])
    .map(([, s]) => s)
    .join(',');
}

export const anyChannel = (c: Channels) => c.fbFeed || c.fbStory || c.igFeed || c.igStory;

/** Kısa özet: "Facebook gönderi + hikâye · Instagram hikâye". */
export function channelsLabel(c: Channels): string {
  const part = (name: string, feed: boolean, story: boolean) =>
    feed && story ? `${name} gönderi + hikâye` : feed ? `${name} gönderi` : story ? `${name} hikâye` : null;
  return [part('Facebook', c.fbFeed, c.fbStory), part('Instagram', c.igFeed, c.igStory)].filter(Boolean).join(' · ') || 'Facebook ve Instagram kapalı';
}
