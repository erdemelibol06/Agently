/** Paylaşım metinlerinin üslubu (Ayarlar → Metin tonu). Yasaklı ifadeler kuralı her tonda geçerlidir. */

export type TextTone = 'dengeli' | 'resmi' | 'samimi' | 'kisa';

export const TONE_KEY = 'text_tone';
export const DEFAULT_TONE: TextTone = 'dengeli';

export const TONE_OPTIONS: { value: TextTone; label: string; description: string; sample: string }[] = [
  {
    value: 'dengeli',
    label: 'Dengeli',
    description: 'Sade, samimi ve kurumsal; çoğu acente için uygun.',
    sample: 'Yeni yılın sağlık, huzur ve mutluluk getirmesini dileriz. Sevdiklerinizle birlikte güzel günler geçirmeniz dileğiyle.',
  },
  {
    value: 'resmi',
    label: 'Resmî',
    description: '"Siz" diliyle, ölçülü ve kurumsal.',
    sample: 'Yeni yılın siz değerli müşterilerimize sağlık, huzur ve başarı getirmesini temenni ederiz.',
  },
  {
    value: 'samimi',
    label: 'Samimi',
    description: 'Sıcak, yakın ve içten; uygunsa bir emoji.',
    sample: 'Yeni yıl hepimize sağlık ve bol mutluluk getirsin! Sevdiklerinizle keyifli bir yılbaşı geçirmenizi dileriz 🎉',
  },
  {
    value: 'kisa',
    label: 'Kısa ve net',
    description: 'Bir iki kısa cümle, doğrudan mesaj.',
    sample: 'Sağlıklı ve huzurlu bir yeni yıl dileriz.',
  },
];

export function parseTone(raw: string | null | undefined): TextTone {
  return TONE_OPTIONS.some((o) => o.value === raw) ? (raw as TextTone) : DEFAULT_TONE;
}

/** Yapay zekâya verilecek üslup talimatı. Anma ve dini günlerde ton ne olursa olsun ağırbaşlılık korunur. */
export function toneInstruction(tone: TextTone | undefined, opts: { solemn?: boolean; religious?: boolean } = {}): string {
  const respectful = opts.solemn || opts.religious;
  switch (tone ?? DEFAULT_TONE) {
    case 'resmi':
      return 'Üslup: resmî ve kurumsal yaz; "siz" diliyle hitap et, emoji kullanma, ölçülü ve saygılı bir dil seç.';
    case 'samimi':
      return respectful
        ? 'Üslup: içten ve sıcak yaz ama bu günün ağırbaşlılığını koru; emoji kullanma.'
        : 'Üslup: samimi, sıcak ve yakın yaz; okuyana doğrudan seslen. Uygunsa tek bir emoji kullanabilirsin.';
    case 'kisa':
      return 'Üslup: kısa ve net yaz; en fazla iki kısa cümle, gereksiz süs ve emoji yok.';
    default:
      return '';
  }
}

/** Metin uzunluğu talimatı. */
export function lengthInstruction(tone: TextTone | undefined): string {
  return tone === 'kisa' ? '1-2 kısa cümlelik' : '2-4 cümlelik';
}
