/** İlk kullanım: Takvim'deki "Başlangıç" kontrol listesi (saf mantık). */

export const ONBOARDING_KEY = 'onboarding_dismissed';

export interface StartState {
  hasProfile: boolean;
  hasLogo: boolean;
  hasChecker: boolean;
  producing: boolean;
  hasPoolItems: boolean;
  postCount: number;
  socialConnected: boolean;
  backedUp: boolean;
}

export type StartStepId = 'profil' | 'anahtar' | 'uretim' | 'onay' | 'baglanti' | 'yedek';

export interface StartStep {
  id: StartStepId;
  title: string;
  hint: string;
  done: boolean;
  /** Açılacak ekran. */
  route: string;
}

export function startSteps(s: StartState): StartStep[] {
  return [
    { id: 'profil', title: 'Acente bilgileri ve logo', hint: 'Görsellerde adınız, telefonunuz ve logonuz yer alır.', done: s.hasProfile && s.hasLogo, route: '/ayarlar/kimlik' },
    { id: 'anahtar', title: 'Ücretsiz Gemini anahtarı', hint: 'Görseller konuyla uyumu denetlenerek eklenir; bunun için gerekir.', done: s.hasChecker, route: '/ayarlar/yapay-zeka' },
    { id: 'uretim', title: 'Görselleri hazırla', hint: 'Önümüzdeki 30 günün özel günleri için görseller üretilir.', done: s.producing || s.hasPoolItems || s.postCount > 0, route: '/' },
    { id: 'onay', title: 'İlk içeriği onayla', hint: "Havuz'da seçim bekleyen bir günü açıp görsel seçin ya da Toplu hazırla'yı kullanın.", done: s.postCount > 0, route: '/havuz' },
    { id: 'baglanti', title: 'Facebook ve Instagram bağla', hint: 'Paylaşımlar Facebook\'ta kendiliğinden, Instagram\'da tek dokunuşla yayınlanır.', done: s.socialConnected, route: '/otomatik-paylasim' },
    { id: 'yedek', title: 'İlk yedeği al', hint: 'Telefon değişirse her şey yedekten geri gelir.', done: s.backedUp, route: '/yedekleme' },
  ];
}

/** Kart gösterilsin mi: kapatılmadıysa ve en az bir adım eksikse. */
export function showStartCard(steps: StartStep[], dismissed: boolean): boolean {
  return !dismissed && steps.some((s) => !s.done);
}

export function progressText(steps: StartStep[]): string {
  return `${steps.filter((s) => s.done).length}/${steps.length} adım tamam`;
}

/** Örnek paylaşımlar için yaklaşan günlerden en fazla 4 farklı tür seçer: özel gün, ürün, sözlük, kampanya ya da ikinci özel gün. */
export function pickSamples<T extends { dayId: string; category: string; campaign?: unknown }>(list: T[], isGlossary: (dayId: string) => boolean): T[] {
  const special = list.filter((o) => o.category !== 'urun' && !isGlossary(o.dayId));
  const product = list.find((o) => o.category === 'urun' && !o.campaign);
  const glossary = list.find((o) => isGlossary(o.dayId));
  const campaign = list.find((o) => !!o.campaign);
  const out = [special[0], product, glossary, campaign ?? special[1]].filter((x): x is T => !!x);
  return [...new Set(out)].slice(0, 4);
}
