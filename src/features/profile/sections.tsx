import React from 'react';
import type { IconName } from '@/components';
import { AiSection } from './AiSection';
import { TemplatesSection } from './TemplatesSection';
import { HashtagSection } from './HashtagSection';
import { ToneSection } from './ToneSection';
import { GlossarySection } from './GlossarySection';
import { SourcesSection } from './SourcesSection';
import { AlbumsSection } from './AlbumsSection';
import { BrandSection } from './BrandSection';
import { IdentitySection } from './IdentitySection';
import type { SectionChrome } from './SectionScaffold';

export type SectionId = 'kimlik' | 'marka' | 'albumler' | 'yapay-zeka' | 'sablonlar' | 'hashtagler' | 'metin-tonu' | 'sozluk' | 'kaynaklar';

export interface SectionDef {
  id: SectionId;
  /** Sihirbazdaki ana adım: Profil, Yapay zekâ, Şablonlar, Kaynaklar. */
  group: string;
  title: string;
  icon: IconName;
  /** Ayarlar'da görünür mü (yakında olanlar pasif görünür). */
  available: boolean;
  /** Sihirbaz dışında nerede açılır: Ayarlar (`/ayarlar/[section]`) ya da İçerik (`/icerik/[section]`). */
  place: 'ayarlar' | 'icerik';
  /** Kurulum sihirbazında adım olarak gelsin mi (varsayılan evet). */
  wizard?: boolean;
  render: (chrome: SectionChrome) => React.ReactNode;
}

export const SECTIONS: SectionDef[] = [
  { id: 'kimlik', group: 'Profil', title: 'Acente bilgileri', icon: 'building', available: true, place: 'ayarlar', render: (c) => <IdentitySection chrome={c} /> },
  { id: 'marka', group: 'Profil', title: 'Kurumsal kimlik', icon: 'palette', available: true, place: 'ayarlar', render: (c) => <BrandSection chrome={c} /> },
  { id: 'albumler', group: 'Profil', title: 'Fotoğraf albümleri', icon: 'folder', available: true, place: 'icerik', wizard: false, render: (c) => <AlbumsSection chrome={c} /> },
  { id: 'yapay-zeka', group: 'Yapay zekâ', title: 'Yapay zekâ modelleri', icon: 'key', available: true, place: 'ayarlar', render: (c) => <AiSection chrome={c} /> },
  { id: 'sablonlar', group: 'Şablonlar', title: 'Şablonlar', icon: 'studio', available: true, place: 'icerik', render: (c) => <TemplatesSection chrome={c} /> },
  { id: 'hashtagler', group: 'Şablonlar', title: 'Hashtagler', icon: 'share', available: true, place: 'icerik', render: (c) => <HashtagSection chrome={c} /> },
  { id: 'metin-tonu', group: 'Şablonlar', title: 'Metin tonu', icon: 'sparkle', available: true, place: 'icerik', render: (c) => <ToneSection chrome={c} /> },
  { id: 'sozluk', group: 'Kaynaklar', title: 'Sigorta Sözlüğü', icon: 'info', available: true, place: 'icerik', render: (c) => <GlossarySection chrome={c} /> },
  { id: 'kaynaklar', group: 'Kaynaklar', title: 'Kaynak güncelleme', icon: 'refresh', available: true, place: 'ayarlar', render: (c) => <SourcesSection chrome={c} /> },
];

export const WIZARD_GROUPS = ['Profil', 'Yapay zekâ', 'Şablonlar', 'Kaynaklar'];

export function findSection(id: string | undefined, place?: SectionDef['place']): SectionDef | undefined {
  return SECTIONS.find((s) => s.id === id && (!place || s.place === place));
}

/** İçerik sekmesindeki bölümler. */
export type ContentSectionId = 'sablonlar' | 'hashtagler' | 'metin-tonu' | 'sozluk' | 'albumler';

/** Kurulum sihirbazının adımları. */
export const WIZARD_SECTIONS: SectionDef[] = SECTIONS.filter((s) => s.wizard !== false);
