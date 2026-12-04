import React from 'react';
import { EmptyState, type IconName } from '@/components';
import { SectionScaffold, type SectionChrome } from './SectionScaffold';

interface Props {
  chrome: SectionChrome;
  title: string;
  subtitle: string;
  icon: IconName;
  message: string;
}

/** Henüz geliştirilmemiş sihirbaz adımları için yer tutucu. */
export function ComingSoonSection({ chrome, title, subtitle, icon, message }: Props) {
  return (
    <SectionScaffold chrome={chrome} title={title} subtitle={subtitle} onSubmit={() => true}>
      <EmptyState icon={icon} title="Bu özellik hazırlanıyor" message={message} />
    </SectionScaffold>
  );
}
