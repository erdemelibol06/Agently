import React, { useState } from 'react';
import { View } from 'react-native';
import { AppText, StepProgress } from '@/components';
import { WIZARD_GROUPS, WIZARD_SECTIONS as SECTIONS } from '@/features/profile/sections';
import { useTheme } from '@/theme';
import { RestoreStart } from './RestoreStart';
import { useSetup } from './SetupContext';

/**
 * İlk açılış sihirbazı. Adımlar sırayla ilerler; tamamlanmadan ana ekrana
 * geçilmez. Kalınan adım kaydedilir, uygulama kapanırsa oradan devam edilir.
 */
export function SetupWizard() {
  const t = useTheme();
  const { initialStep, saveStep, completeSetup } = useSetup();
  const [step, setStep] = useState(Math.min(initialStep, SECTIONS.length - 1));

  const section = SECTIONS[step];
  const groupIndex = WIZARD_GROUPS.indexOf(section.group);
  const inGroup = SECTIONS.filter((s) => s.group === section.group);
  const subIndex = inGroup.indexOf(section);
  const isLast = step === SECTIONS.length - 1;

  const go = (next: number) => {
    setStep(next);
    saveStep(next).catch(() => {});
  };

  const headerTop = (
    <View style={{ gap: t.spacing.md, marginBottom: t.spacing.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <AppText variant="overline" color="textSecondary">
          Agently kurulumu
        </AppText>
        <AppText variant="caption" color="textSecondary">
          Adım {groupIndex + 1} / {WIZARD_GROUPS.length}
        </AppText>
      </View>
      <StepProgress total={SECTIONS.length} current={step} />
      {step === 0 ? <RestoreStart /> : null}
    </View>
  );

  return (
    <View style={{ flex: 1 }} key={section.id}>
      {section.render({
        mode: 'setup',
        headerTop,
        eyebrow: inGroup.length > 1 ? `${section.group} · ${subIndex + 1}/${inGroup.length}` : section.group,
        isLast,
        onBack: step > 0 ? () => go(step - 1) : undefined,
        onDone: () => {
          if (isLast) completeSetup();
          else go(step + 1);
        },
      })}
    </View>
  );
}
