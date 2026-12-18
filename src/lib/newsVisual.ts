import type { Trend, TrendTone } from './trends';

/**
 * Gündem / son dakika haberinden görsel sahnesi (İngilizce, görsel modeline gider).
 * Önce yapay zekâya habere özel sahne yazdırılır (buildNewsSceneRequest); yazılamazsa konu türüne göre
 * elle yazılmış güvenli sahneler kullanılır (newsFallbackScenes). Sahnelerde yazı, logo, bayrak, gerçek kişi,
 * hasar/yaralı görüntüsü yoktur; olay değil, acentenin mesajı (hazırlık, dikkat, dayanışma) gösterilir.
 */

type Group = 'deprem' | 'sel' | 'kar' | 'yangin' | 'firtina' | 'sicak' | 'trafik' | 'akaryakit' | 'ekonomi' | 'saglik' | 'egitim' | 'spor' | 'sehit' | 'sigorta' | 'kultur' | 'genel';

const lower = (s: string) => s.replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');

// Kelime sınırı Türkçe harflerle: JS'deki \b "ç, ş, ı" gibi harfleri sınır sayar ("karşı" → kar, "amaç" → maç,
// "zaman" → zam, "başı" → aşı, "kazandı" → kaza gibi yanlış eşleşmeler olmasın).
const RULES: [Group, RegExp][] = [
  ['sehit', /şehit|şehadet/],
  ['deprem', /deprem|sarsıntı|afad|kandilli|artçı/],
  ['sel', /(?<![a-zçğıöşüâî])sel(?:de|e|i|in)?(?![a-zçğıöşüâî])|taşkın|sağanak|kuvvetli yağış|su baskın/],
  ['kar', /(?<![a-zçğıöşüâî])kar(?![a-zçğıöşüâî])|kar yağış|kar tatili|(?<![a-zçğıöşüâî])tipi(?![a-zçğıöşüâî])|buzlanma|(?<![a-zçğıöşüâî])don(?![a-zçğıöşüâî])|zincir|(?<![a-zçğıöşüâî])çığ/],
  ['yangin', /yangın|(?<![a-zçğıöşüâî])alev/],
  ['firtina', /fırtına|hortum|rüzgar|(?<![a-zçğıöşüâî])dolu(?![a-zçğıöşüâî])|lodos|poyraz/],
  ['sicak', /sıcak hava|sıcaklık|kavurucu|kuraklık/],
  ['trafik', /trafik|yol kapa|yolu kapa|otoyol|köprü|(?<![a-zçğıöşüâî])kaza(?![nk])|ehliyet|muayene|hız sınırı|radar/],
  ['akaryakit', /akaryakıt|benzin|motorin|(?<![a-zçğıöşüâî])lpg|mazot/],
  ['ekonomi', /(?<![a-zçğıöşüâî])zam(?!an)|asgari ücret|enflasyon|(?<![a-zçğıöşüâî])faiz|(?<![a-zçğıöşüâî])dolar(?!ak)|(?<![a-zçğıöşüâî])euro|(?<![a-zçğıöşüâî])altın|emekli|maaş|vergi|kredi|(?<![a-zçğıöşüâî])kira(?!z)/],
  ['saglik', /(?<![a-zçğıöşüâî])grip|salgın|hastane|sağlık|(?<![a-zçğıöşüâî])aşı(?!r)|virüs/],
  ['egitim', /(?<![a-zçğıöşüâî])okul|öğrenci|eğitim|sınav|karne|(?<![a-zçğıöşüâî])yks|(?<![a-zçğıöşüâî])lgs/],
  ['spor', /(?<![a-zçğıöşüâî])maç|(?<![a-zçğıöşüâî])gol(?!f)|şampiyon|(?<![a-zçğıöşüâî])lig|derbi|milli takım|(?<![a-zçğıöşüâî])final|(?<![a-zçğıöşüâî])kupa|olimpiyat/],
  ['sigorta', /sigorta|(?<![a-zçğıöşüâî])dask|kasko|poliçe|tramer|seddk/],
  ['kultur', /(?<![a-zçğıöşüâî])oyun|konsol|fragman|(?<![a-zçğıöşüâî])film|(?<![a-zçğıöşüâî])dizi(?![nl])|konser|sinema|albüm|vizyon|festival/],
];

export function newsGroup(t: Pick<Trend, 'title' | 'newsTitle' | 'kind'>): Group {
  const text = lower(`${t.title} ${t.newsTitle}`);
  if (t.kind === 'sehit') return 'sehit';
  for (const [g, re] of RULES) if (re.test(text)) return g;
  if (t.kind === 'afet') return 'firtina';
  if (t.kind === 'tatil') return 'kar';
  if (t.kind === 'kultur') return 'kultur';
  return 'genel';
}

const SCENES: Record<Group, string[]> = {
  deprem: [
    'A family of three seen from behind calmly packing an emergency kit at a kitchen table at dusk: a flashlight, bottled water, a first-aid box and a whistle neatly laid out, warm lamp light',
    'A cozy living room where a tall bookcase is securely fastened to the wall with metal brackets, a father seen from behind tightening the last screw, soft morning light',
    'An orange emergency backpack ready beside the front door of a calm modern apartment, a pair of sneakers and a flashlight next to it, gentle evening light',
  ],
  sel: [
    'A quiet suburban street after rain, glistening wet asphalt and clear storm drains, a person seen from behind with an umbrella walking safely on the raised sidewalk, soft grey light',
    'A homeowner seen from behind moving boxes onto high shelves in a tidy basement, rain visible through a small window, warm work light',
    'Raindrops on a large window overlooking a calm city, a mug of tea and a folded raincoat on the windowsill, moody cinematic light',
  ],
  kar: [
    'A snowy residential street in the early morning, a car with winter tires and snow chains driving slowly with headlights on, soft blue light and falling snowflakes',
    'Children seen from behind in colorful winter coats building a snowman in a quiet snowy park, warm golden morning light, joyful mood',
    'A person seen from behind brushing snow off a car windshield on a calm winter morning, steam rising from a thermos on the car roof',
  ],
  yangin: [
    'A modern kitchen with a red fire extinguisher mounted beside the door and a smoke detector on the ceiling, a person seen from behind checking it, calm warm light',
    'A green pine forest at golden hour with a clear hiking path and a stone-ringed, fully extinguished campfire, peaceful and safe atmosphere',
    'Firefighter helmet and gloves resting on a wooden bench in a sunlit fire station, symbol of gratitude and readiness, warm tones',
  ],
  firtina: [
    'Dark dramatic storm clouds over a calm suburban neighborhood, trees bending slightly, cars parked safely in a covered carport, cinematic light',
    'A family seen from behind watching a storm through a large living room window, cozy blanket and warm lamp light inside, safe and calm mood',
    'Garden furniture neatly secured and stacked under a covered porch as wind picks up, dramatic sky, a person seen from behind closing the shutters',
  ],
  sicak: [
    'A shaded city park bench under a large tree on a hot sunny afternoon, a reusable water bottle and a sun hat resting on it, bright warm light',
    'A car parked in the shade with a windshield sun shade unfolded, heat haze over the road in the distance, bright summer light',
    'A glass of iced water with lemon on a balcony table, sheer curtains moving in a light breeze, bright summer afternoon',
  ],
  trafik: [
    'A quiet multi-lane highway at dusk, cars keeping safe distance with headlights on, long-exposure light trails, calm cinematic mood',
    'A driver seen from behind fastening the seat belt in a modern car interior, sunrise over the road ahead through the windshield',
    'A pedestrian crossing at a calm city intersection, a car stopped politely at the white line, soft evening light',
  ],
  akaryakit: [
    'A modern clean fuel station at night with soft canopy lights, a single car parked at the pump, a driver seen from behind, cinematic blue and amber tones',
    'A family car on an open country road at sunrise, efficient calm driving, wide landscape with soft golden light',
    'A close-up of a car dashboard with the fuel gauge, blurred road ahead through the windshield at golden hour',
  ],
  ekonomi: [
    'A couple seen from behind planning their household budget at a kitchen table with a notebook, a cup of coffee and a small potted plant, warm morning light',
    'A glass jar of coins with a small green sprout growing from it on a wooden table, soft natural light, symbol of careful saving',
    'A cozy family home exterior at golden hour with a small garden, warm windows glowing, feeling of security and stability',
  ],
  saglik: [
    'A calm bright doctor’s office with a stethoscope on a wooden desk and a green plant by the window, soft morning light',
    'A family seen from behind walking together in a green park on a sunny morning, healthy and peaceful mood',
    'A bedside table with a glass of water, a cup of herbal tea and a folded blanket, soft warm light, gentle recovery mood',
  ],
  egitim: [
    'Children seen from behind with colorful backpacks walking along a safe school route with a crossing guard, bright morning light',
    'A neat study desk at home with books, colored pencils and a warm desk lamp, a child seen from behind reading, cozy evening light',
    'A yellow school bus parked in front of a modern school at sunrise, empty quiet schoolyard, fresh calm mood',
  ],
  spor: [
    'A packed stadium at night seen from the stands with fans seen from behind holding up scarves without any logos, bright floodlights and confetti, joyful atmosphere',
    'A football resting on the white center line of a green pitch under evening floodlights, dramatic celebratory light',
    'A golden trophy shape glowing on a dark podium with soft spotlights and falling confetti, no text or emblems',
  ],
  sehit: [
    'A single red carnation lying on a white marble surface, soft morning light, deep silence and respect, minimal composition',
    'Soft candle light in a dark calm space with white lilies, quiet remembrance mood, muted tones',
    'A calm sunrise over quiet hills with mist in the valleys, peaceful and respectful atmosphere, muted warm colors',
  ],
  sigorta: [
    'An insurance advisor seen from behind talking with a young couple across a bright modern office desk, a house model and car keys on the desk, warm natural light',
    'A cozy family home and a car in the driveway at golden hour, sense of protection and peace, warm tones',
    'A young family seen from behind walking hand in hand toward their home on a sunny evening, feeling of security',
  ],
  kultur: [
    'A cozy living room at night, a person seen from behind on a sofa holding a plain unbranded game controller in front of a large screen glowing with abstract neon colors, snacks on the coffee table, no recognizable game or characters',
    'A movie theater audience seen from behind in comfortable red seats, faces lit by the soft glow of a blank bright screen, popcorn buckets, cinematic warm light, no posters or logos',
    'A crowd seen from behind at an open-air evening concert with colorful stage lights and confetti, hands in the air, no band visible, no logos or text',
  ],
  genel: [
    'A calm modern city skyline at dawn with soft light over rooftops, quiet streets and a sense of a new day, cinematic wide shot',
    'A cozy living room with a family seen from behind gathered on the sofa in warm lamp light, feeling of safety and togetherness',
    'A person seen from behind standing at a large window with a cup of coffee looking at the morning city, calm reflective mood',
  ],
};

/** Habere uygun hazır sahneler (yapay zekâ yazamazsa). */
export function newsFallbackScenes(t: Pick<Trend, 'title' | 'newsTitle' | 'kind'>): string[] {
  return SCENES[newsGroup(t)];
}

/** Habere özel sahne yazdırma isteği (metin hizmeti). Yanıt: {"scenes": [string, string, string]}. */
export function buildNewsSceneRequest(t: Pick<Trend, 'title' | 'newsTitle' | 'kind'>, tone: TrendTone): { system: string; user: string; maxTokens: number; json: true } {
  const mood = {
    kutlama: 'joyful and celebratory',
    bilgi: 'informative, calm and reassuring',
    gecmis: 'calm, supportive and hopeful (wishing a quick recovery), never showing damage, victims or injured people',
    taziye: 'solemn, minimal and respectful remembrance; no people, no celebration',
    duyuru: 'clear and calm public announcement mood, practical safety',
  }[tone];
  return {
    system: [
      'You are an art director writing English image prompts for the social media posts of a local insurance agency, based on a Turkish news headline.',
      'Reply ONLY with JSON: {"scenes": [string, string, string]}.',
      'Rules:',
      '- Each scene is one or two vivid sentences (max 55 words): main subject, 3-4 concrete props, setting, time of day and light.',
      '- Show the agency message related to the news (preparedness, caution, solidarity, safety, celebration), NOT the incident itself.',
      '- Never show damage, destruction, fire, crashes, injured or dead people, weapons, police tape or emergency victims.',
      '- No text, letters, numbers, logos, flags, religious symbols, real or famous people, politicians, team emblems; people only seen from behind or at a distance.',
      '- Never name any country, city or landmark.',
      '- The three scenes must differ (different subject or setting), all clearly about the same news theme.',
      t.kind === 'kultur'
        ? '- Pop culture topic (game, film, series, concert): only evoke the general mood or genre (e.g. neon night city, cozy gaming evening, cinema glow); never show recognizable characters, game or film titles, posters, screenshots, consoles with brand marks or famous people.'
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
    user: [`Headline (Turkish): ${t.title}`, t.newsTitle ? `Details (Turkish): ${t.newsTitle}` : '', `Mood: ${mood}.`].filter(Boolean).join('\n'),
    maxTokens: 500,
    json: true,
  };
}

const FORBIDDEN = /\b(blood|corpse|dead|injur|wound|victim|weapon|gun|police tape|wreck|crash|rubble|destroy|burning|flames?|explosion|flag|logo|text|letters?|politician|president)\b/i;

/** Yapay zekâ yanıtından sahneleri güvenle çıkarır; uygunsuz sahneler atılır. */
export function parseNewsScenes(text: string): string[] {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const j = JSON.parse(m[0]) as { scenes?: unknown };
    const list = Array.isArray(j.scenes) ? j.scenes : [];
    return list
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 400))
      // "no text, no logos" gibi olumsuz ifadeler yasak kelime sayılmaz.
      .filter((x) => x.length >= 20 && !FORBIDDEN.test(x.replace(/\b(no|without)\s[^.;]*/gi, '')))
      .slice(0, 3);
  } catch {
    return [];
  }
}
