/**
 * Haftalık hikâyeler: her pazartesi "Mutlu haftalar", her cuma "Hayırlı cumalar". Yalnızca hikâye olarak paylaşılır
 * (Facebook ve Instagram hikâyesi; akışa gönderi düşmez). Görseller önümüzdeki 4 ay için Havuz'da hazırlanır,
 * kullanıcı onaylar; sunucu saati gelince hikâyeyi paylaşır.
 */
import { addDays, weekdayOf, type IsoDate, type Occurrence } from './calendar/engine';

export const STORY_PREFIX = 'hikaye-';
/** Görsellerin önceden hazırlandığı süre (gün): yaklaşık 4 ay. */
export const STORY_DAYS = 120;
export const STORY_PREFS_KEY = 'weekly_stories';

export type StorySeriesId = 'pazartesi' | 'cuma';

export interface WeeklyStoryPrefs {
  enabled: boolean;
  monday: boolean;
  friday: boolean;
  /** "SS:DD" */
  time: string;
  fb: boolean;
  ig: boolean;
}

export const DEFAULT_STORY_PREFS: WeeklyStoryPrefs = { enabled: false, monday: true, friday: true, time: '07:00', fb: true, ig: true };

export function parseStoryPrefs(raw: string | null | undefined): WeeklyStoryPrefs {
  try {
    const j = raw ? (JSON.parse(raw) as Partial<WeeklyStoryPrefs>) : {};
    const time = typeof j.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(j.time) ? j.time : DEFAULT_STORY_PREFS.time;
    const b = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
    return {
      enabled: b(j.enabled, DEFAULT_STORY_PREFS.enabled),
      monday: b(j.monday, true),
      friday: b(j.friday, true),
      time,
      fb: b(j.fb, true),
      ig: b(j.ig, true),
    };
  } catch {
    return { ...DEFAULT_STORY_PREFS };
  }
}

export const isStoryDay = (dayId: string | null | undefined): boolean => !!dayId && dayId.startsWith(STORY_PREFIX);

interface Series {
  id: StorySeriesId;
  weekday: number;
  name: string;
  headline: string;
  category: string;
  description: string;
  tags: string[];
  visual: NonNullable<Occurrence['visual']>;
}

/** Her alternatif ve her hafta farklı bir sahne (tarih sahne seçimine katılır). */
export const STORY_SERIES: Record<StorySeriesId, Series> = {
  pazartesi: {
    id: 'pazartesi',
    weekday: 1,
    name: 'Hikâye · Mutlu haftalar',
    headline: 'Mutlu haftalar',
    category: 'genel',
    description: 'Pazartesi sabahı takipçilere iyi bir hafta dileyen kısa, sıcak ve enerjik bir hikâye.',
    tags: ['MutluHaftalar', 'İyiHaftalar'],
    visual: {
      scene: 'a steaming cup of coffee on a sunlit wooden desk next to an open planner, soft morning light, fresh start mood',
      stock: 'morning coffee desk sunlight',
      scenes: [
        { scene: 'sunrise over a calm city skyline with soft golden light, a new week beginning', stock: 'city sunrise skyline' },
        { scene: 'a bright modern office desk with a laptop, a small green plant and a coffee mug in early morning light', stock: 'office desk morning' },
        { scene: 'fresh spring flowers in a vase on a white table by a window with morning sun', stock: 'flowers window morning' },
        { scene: 'an empty scenic road through green hills at sunrise, open journey ahead', stock: 'road sunrise hills' },
        { scene: 'a cozy breakfast table with tea glasses, simit and morning sunlight, Turkish breakfast mood', stock: 'turkish breakfast tea' },
        { scene: 'a person stretching happily by a large window at sunrise, energetic start, seen from behind', stock: 'morning stretch window' },
        { scene: 'a calendar page and a cup of coffee with a pen, organized fresh week, clean flat lay', stock: 'calendar coffee flat lay' },
        { scene: 'a sailing boat on a calm sea at dawn, gentle waves and pastel sky', stock: 'sailboat dawn sea' },
        { scene: 'a green park path with trees and early morning sunbeams, peaceful start of the week', stock: 'park path morning sun' },
        { scene: 'hot air balloons rising over a valley at sunrise, uplifting and hopeful', stock: 'hot air balloons sunrise' },
      ],
    },
  },
  cuma: {
    id: 'cuma',
    weekday: 5,
    name: 'Hikâye · Hayırlı cumalar',
    headline: 'Hayırlı cumalar',
    category: 'dini',
    description: 'Cuma günü takipçilere hayırlı cumalar dileyen sade, huzurlu ve saygılı bir hikâye.',
    tags: ['HayırlıCumalar', 'Cuma'],
    visual: {
      scene: 'a calm mosque silhouette with slender minarets against a soft golden sky, peaceful and respectful',
      stock: 'mosque silhouette golden sky',
      scenes: [
        { scene: 'a beautiful mosque dome and minarets at blue hour with soft warm lights, serene atmosphere', stock: 'mosque blue hour' },
        { scene: 'ornate turquoise Islamic geometric tile pattern in soft light, elegant and calm', stock: 'islamic tile pattern' },
        { scene: 'a mosque courtyard with a fountain and pigeons in gentle morning light', stock: 'mosque courtyard fountain' },
        { scene: 'white roses and a string of prayer beads on a wooden table in soft window light', stock: 'prayer beads roses' },
        { scene: 'a mosque reflected in calm water at sunset, warm peaceful colors', stock: 'mosque reflection sunset' },
        { scene: 'an old Ottoman mosque interior with arches, carpets and light rays through windows, no people', stock: 'mosque interior light' },
        { scene: 'a lantern glowing softly at dusk with a distant mosque silhouette', stock: 'lantern mosque dusk' },
        { scene: 'Bosphorus view with mosque minarets on the skyline at golden hour', stock: 'istanbul mosque skyline' },
        { scene: 'green tulips and soft light in front of a mosque wall with calligraphy-like ornaments, no readable text', stock: 'tulips mosque' },
        { scene: 'a quiet mosque garden with cypress trees in soft morning mist', stock: 'mosque garden cypress' },
      ],
    },
  },
};

export function storyOccurrence(id: StorySeriesId, date: IsoDate): Occurrence {
  const s = STORY_SERIES[id];
  return {
    dayId: `${STORY_PREFIX}${id}`,
    name: s.name,
    category: s.category,
    description: s.description,
    visual: s.visual,
    greeting: s.headline,
    headline: s.headline,
    tags: s.tags,
    start: date,
    end: date,
    estimated: false,
  };
}

export function storySeriesOf(dayId: string): StorySeriesId | null {
  const id = dayId.slice(STORY_PREFIX.length);
  return isStoryDay(dayId) && (id === 'pazartesi' || id === 'cuma') ? id : null;
}

/** [from, from+days] aralığındaki haftalık hikâye günleri. */
export function storyOccurrences(prefs: WeeklyStoryPrefs, from: IsoDate, days: number): Occurrence[] {
  if (!prefs.enabled) return [];
  const want = (Object.values(STORY_SERIES) as Series[]).filter((s) => (s.id === 'pazartesi' ? prefs.monday : prefs.friday));
  const out: Occurrence[] = [];
  const end = addDays(from, days);
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const wd = weekdayOf(d);
    for (const s of want) if (s.weekday === wd) out.push(storyOccurrence(s.id, d));
  }
  return out;
}
