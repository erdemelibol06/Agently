/**
 * Reklam görsellerinin hazır istemleri. Kullanıcı yalnızca Türkçesini görür ve düzenler; görsel modeline
 * özenle yazılmış İngilizcesi gönderilir. Türkçe metin değiştirilirse İngilizcesi yapay zekâyla çevrilip saklanır.
 * Tüm sahneler yazısızdır: reklamın yazıları (başlık, kartlar, çağrı) uygulama tarafından kusursuz Türkçeyle basılır.
 */

export interface ScenePair {
  tr: string;
  en: string;
}

export interface BackgroundPreset extends ScenePair {
  name: string;
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    name: 'Köprülü kıyı, gün batımı',
    tr: 'Deniz kıyısında şehir manzarası, uzakta asma köprü, tarihi kule ve tepeler; gün batımında sıcak altın ışık, açık ve aydınlık gökyüzü',
    en: 'Panoramic waterfront city view with a suspension bridge in the distance, a historic stone tower and hillside houses, calm sea reflecting warm golden sunset light, bright open sky with soft clouds',
  },
  {
    name: 'Modern şehir, mavi saat',
    tr: 'Modern şehir silueti, cam gökdelenler ve yumuşak şehir ışıkları; mavi saatte sakin ve aydınlık gökyüzü',
    en: 'Modern city skyline with glass skyscrapers and soft city lights at blue hour, calm luminous sky with gentle gradient from deep blue to warm peach near the horizon',
  },
  {
    name: 'Sahil yolu, sabah',
    tr: 'Deniz kenarından geçen sahil yolu, palmiyeler ve masmavi deniz; sabah güneşi, ferah ve temiz bir hava',
    en: 'Scenic coastal road running along a turquoise sea with palm trees, fresh morning sunlight, clean airy atmosphere and a clear bright sky',
  },
  {
    name: 'Yeşil doğa',
    tr: 'Yeşil tepeler arasından kıvrılarak geçen asfalt yol, uzakta küçük bir kasaba; aydınlık gökyüzü ve yumuşak gün ışığı',
    en: 'Winding asphalt road through lush green rolling hills with a small town in the distance, soft daylight and a bright sky with light clouds',
  },
  {
    name: 'Sade stüdyo',
    tr: 'Sade ve açık stüdyo zemini; yumuşak mavi ve beyaz tonlarda soyut ışık geçişleri, hafif parlak dalgalar',
    en: 'Clean bright studio backdrop with soft abstract gradients in light blue and white, subtle glossy flowing waves of light, minimal and elegant',
  },
  {
    name: 'Ev ve aile mahallesi',
    tr: 'Ağaçlı, sakin bir mahallede modern müstakil evler; ikindi güneşi, huzurlu ve sıcak bir atmosfer',
    en: 'Quiet tree-lined residential street with modern detached family homes, warm late-afternoon sunlight, peaceful and welcoming atmosphere',
  },
];

/** Ürün kartlarının görsel istemleri (ürün kimliğine göre). */
export const PRODUCT_AD_SCENES: Record<string, ScenePair> = {
  trafik: {
    tr: 'Asfalt yolda ilerleyen lacivert modern bir otomobil, farları yanık; arkada şehir silueti, gün batımı ışığı',
    en: 'A sleek dark navy modern sedan driving on an asphalt road with headlights on, city skyline softly blurred behind, warm sunset light, dynamic three-quarter front view',
  },
  kasko: {
    tr: 'Islak asfalt üzerinde parlayan metalik bir kalkan, kalkanın ortasında beyaz bir otomobil simgesi; arkada bulanık şehir',
    en: 'A glossy polished metallic shield standing on wet reflective asphalt with a simple white car emblem in its center, blurred city skyline behind, cinematic blue light',
  },
  imm: {
    tr: 'Gece şehir yolunda yan yana ilerleyen otomobiller, kırmızı ve beyaz ışık izleri; güvenli ve düzenli trafik',
    en: 'Cars driving side by side on a city road at dusk, elegant red and white light trails, orderly and safe traffic, cinematic long exposure',
  },
  dask: {
    tr: 'Sağlam temelli, modern bir apartman binası; önünde yeşil bahçe, aydınlık gökyüzü',
    en: 'A solid modern apartment building with strong foundations, green landscaped garden in front, bright clear sky, architectural photography',
  },
  konut: {
    tr: 'Akşam ışıkları yanan sıcak ve modern bir ev, önünde düzenli bir bahçe',
    en: 'A warm modern family house at dusk with glowing windows, neat front garden and a stone path, cozy and safe feeling',
  },
  isyeri: {
    tr: 'Vitrini aydınlık, düzenli küçük bir dükkân; önünde gülümseyen esnaf, sabah ışığı',
    en: 'A tidy small shop with a bright inviting storefront, a smiling shopkeeper standing at the door, soft morning light, no readable signage',
  },
  tss: {
    tr: 'Birbirine sarılmış mutlu bir aile: anne, baba ve çocuk gülümsüyor; sıcak ve doğal ışık',
    en: 'A happy family hugging closely, mother, father and young child smiling warmly, soft natural light, cozy knitwear, candid and heartfelt',
  },
  oss: {
    tr: 'Aydınlık ve modern bir hastane koridorunda gülümseyen doktor ve hasta; güven veren sakin atmosfer',
    en: 'A smiling doctor talking kindly with a patient in a bright modern hospital corridor, calm reassuring atmosphere, soft clean light',
  },
  seyahat: {
    tr: 'Havalimanında büyük camların önünde valiziyle uçağa bakan yolcu; gün batımı',
    en: 'A traveler with a suitcase looking out of large airport windows at an airplane on the runway, golden sunset light, sense of journey',
  },
  'ferdi-kaza': {
    tr: 'Bisiklet kaskı takmış gülümseyen bir genç, parkta bisikletiyle; aydınlık bir gün',
    en: 'A smiling young person wearing a bicycle helmet riding in a sunny park, active and safe lifestyle, bright cheerful daylight',
  },
  hayat: {
    tr: 'Gün batımında sahilde el ele yürüyen bir aile, arkadan görünüm; huzurlu ve sıcak',
    en: 'A family walking hand in hand along a beach at sunset seen from behind, warm golden light, peaceful and hopeful mood',
  },
  bes: {
    tr: 'Bahçede çiçek eken mutlu, emekli bir çift; güneşli ve huzurlu bir gün',
    en: 'A happy retired couple planting flowers together in a sunny garden, relaxed and content, warm soft daylight',
  },
  nakliyat: {
    tr: 'Otoyolda ilerleyen modern bir tır, arkada gün batımı; düzenli ve güvenli taşımacılık',
    en: 'A modern cargo truck driving on a highway at sunset, clean trailer without writing, dynamic and reliable logistics',
  },
  sorumluluk: {
    tr: 'Modern bir ofiste toplantı masasında çalışan profesyoneller; aydınlık ve güven veren ortam',
    en: 'Professionals working together at a meeting table in a bright modern office, confident and trustworthy atmosphere',
  },
  hekim: {
    tr: 'Beyaz önlüklü, steteskoplu gülümseyen bir doktor; aydınlık muayenehane',
    en: 'A smiling doctor in a white coat with a stethoscope in a bright modern clinic, confident and caring',
  },
  avukat: {
    tr: 'Kitaplıklı bir ofiste masasında dosya inceleyen avukat; sıcak ve ciddi bir ortam',
    en: 'A lawyer reviewing files at a wooden desk in an office with bookshelves, warm professional light, documents show no legible writing',
  },
  'mali-musavir': {
    tr: 'Modern ofiste bilgisayar başında çalışan bir mali müşavir; düzenli masa, aydınlık ortam',
    en: 'An accountant working at a computer in a modern office, tidy desk, bright natural light, screens show no legible writing',
  },
  muhendis: {
    tr: 'Şantiyede baretli bir mühendis ve mimar, arkada yükselen modern bina; gün ışığı',
    en: 'An engineer and an architect wearing hard hats at a construction site, a modern building rising behind them, bright daylight',
  },
  eczaci: {
    tr: 'Düzenli raflarıyla aydınlık bir eczane, tezgâhın arkasında gülümseyen eczacı',
    en: 'A bright tidy pharmacy with neat shelves and a smiling pharmacist behind the counter, clean and welcoming, no readable labels',
  },
  tarim: {
    tr: 'Altın sarısı buğday tarlası, uzakta traktör; gün batımında sıcak ışık',
    en: 'A golden wheat field with a tractor in the distance at sunset, warm rich light, abundant harvest',
  },
  evcil: {
    tr: 'Parkta sahibiyle oynayan mutlu bir köpek; aydınlık ve neşeli bir gün',
    en: 'A happy dog playing with its owner in a sunny park, joyful and loving moment, soft natural light',
  },
  tekne: {
    tr: 'Sakin, masmavi bir koyda demirli beyaz bir tekne; güneşli bir gün',
    en: 'A white motor yacht anchored in a calm turquoise bay on a sunny day, clear water and green hills around',
  },
  koltuk: {
    tr: 'Otoyolda ilerleyen modern bir yolcu otobüsü, gün ışığı; güvenli yolculuk',
    en: 'A modern intercity passenger coach driving on a highway in daylight, clean bus without writing, safe journey',
  },
};

/** Ürün kartlarındaki kısa açıklamalar (en fazla iki satır; yasaklı ifade yok). */
export const PRODUCT_AD_COPY: Record<string, string> = {
  trafik: 'Trafikte yasal güvenceniz, her zaman yanınızda.',
  kasko: 'Aracınızı beklenmedik risklere karşı güvence altına alın.',
  imm: 'Trafik sigortasının limitlerini aşan durumlara ek güvence.',
  dask: 'Evinizi depreme karşı yasal güvenceyle koruyun.',
  konut: 'Eviniz ve eşyalarınız için kapsamlı güvence.',
  isyeri: 'İşinizin sürekliliği için doğru teminatlar.',
  tss: 'Özel sağlık hizmetlerine uygun maliyetle, hızlı ve kolay erişim.',
  oss: 'Sağlığınız için geniş kapsamlı güvence.',
  seyahat: 'Yolculuğunuzda sağlık güvenceniz yanınızda.',
  'ferdi-kaza': 'Beklenmedik kazalara karşı size özel güvence.',
  hayat: 'Sevdikleriniz için geleceğe güvence.',
  bes: 'Geleceğiniz için düzenli birikim ve devlet katkısı.',
  nakliyat: 'Yükünüz yolda, güvenceniz yanında.',
  sorumluluk: 'Mesleki riskleriniz için güvence.',
  hekim: 'Hekimliğinizi güvenle sürdürün.',
  avukat: 'Mesleki sorumluluğunuz güvence altında.',
  'mali-musavir': 'Mesleki sorumluluğunuz için güvence.',
  muhendis: 'Projeleriniz güvenle yükselsin.',
  eczaci: 'Eczanenizde mesleki güvence.',
  tarim: 'Emeğiniz ve ürününüz doğal risklere karşı güvencede.',
  evcil: 'Can dostunuzun sağlığı için güvence.',
  tekne: 'Denizde güvenle yol alın.',
  koltuk: 'Yolcularınız için yasal güvence.',
};
