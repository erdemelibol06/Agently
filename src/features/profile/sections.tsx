import React from 'react';
import type { IconName } from '@/components';
import { AiSection } from './AiSection';
import { TemplatesSection } from './TemplatesSection';
import { HashtagSection } from './HashtagSection';
import { GlossarySection } from './GlossarySection';
import { AlbumsSection } from './AlbumsSection';
import { BranchesSection } from './BranchesSection';
import { BrandSection } from './BrandSection';
import { ComingSoonSection } from './ComingSoonSection';
import { IdentitySection } from './IdentitySection';
import type { SectionChrome } from './SectionScaffold';
import { SocialSection } from './SocialSection';

export type SectionId = 'kimlik' | 'subeler' | 'sosyal' | 'marka' | 'albumler' | 'yapay-zeka' | 'sablonlar' | 'hashtagler' | 'intro' | 'sozluk' | 'kaynaklar';

export interface SectionDef {
  id: SectionId;
  /** Sihirbazdaki ana adım: Profil, Yapay zekâ, Şablonlar, Intro, Kaynaklar. */
  group: string;
  title: string;
  icon: IconName;
  /** Ayarlar'da görünür mü (yakında olanlar pasif görünür). */
  available: boolean;
  render: (chrome: SectionChrome) => React.ReactNode;
}

export const SECTIONS: SectionDef[] = [
  { id: 'kimlik', group: 'Profil', title: 'Acente bilgileri', icon: 'building', available: true, render: (c) => <IdentitySection chrome={c} /> },
  { id: 'subeler', group: 'Profil', title: 'Şubeler', icon: 'building', available: true, render: (c) => <BranchesSection chrome={c} /> },
  { id: 'sosyal', group: 'Profil', title: 'Sosyal medya', icon: 'share', available: true, render: (c) => <SocialSection chrome={c} /> },
  { id: 'marka', group: 'Profil', title: 'Kurumsal kimlik', icon: 'palette', available: true, render: (c) => <BrandSection chrome={c} /> },
  { id: 'albumler', group: 'Profil', title: 'Fotoğraf albümleri', icon: 'folder', available: true, render: (c) => <AlbumsSection chrome={c} /> },
  { id: 'yapay-zeka', group: 'Yapay zekâ', title: 'Yapay zekâ modelleri', icon: 'key', available: true, render: (c) => <AiSection chrome={c} /> },
  { id: 'sablonlar', group: 'Şablonlar', title: 'Şablonlar', icon: 'studio', available: true, render: (c) => <TemplatesSection chrome={c} /> },
  { id: 'hashtagler', group: 'Şablonlar', title: 'Hashtagler', icon: 'share', available: true, render: (c) => <HashtagSection chrome={c} /> },
  {
    id: 'intro',
    group: 'Intro',
    title: 'Intro',
    icon: 'sparkle',
    available: false,
    render: (c) => (
      <ComingSoonSection
        chrome={c}
        title="Intro"
        subtitle="Videoların başında ve sonunda kullanılacak kısa giriş."
        icon="sparkle"
        message="Intro üretimi ve ana intro seçimi ilerleyen bir adımda burada açılacak."
      />
    ),
  },
  { id: 'sozluk', group: 'Kaynaklar', title: 'Sigorta Sözlüğü', icon: 'info', available: true, render: (c) => <GlossarySection chrome={c} /> },
  {
    id: 'kaynaklar',
    group: 'Kaynaklar',
    title: 'Kaynak güncelleme',
    icon: 'refresh',
    available: false,
    render: (c) => (
      <ComingSoonSection
        chrome={c}
        title="Kaynak güncelleme"
        subtitle="TSB ve SEDDK kaynaklarının ilk taraması."
        icon="refresh"
        message="SEDDK ve TSB taraması ilerleyen bir adımda burada açılacak."
      />
    ),
  },
];

export const WIZARD_GROUPS = ['Profil', 'Yapay zekâ', 'Şablonlar', 'Intro', 'Kaynaklar'];

export function findSection(id: string | undefined): SectionDef | undefined {
  return SECTIONS.find((s) => s.id === id);
}
