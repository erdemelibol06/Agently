import type { SQLiteDatabase } from 'expo-sqlite';
import { getPosts } from '@/db/contentRepository';
import { getAllPoolItems } from '@/db/poolRepository';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { visionCheckers } from '@/features/ai/vision';
import { lastBackupAt } from '@/features/backup/backupService';
import { getMetaConfig } from '@/features/social/metaService';
import { ONBOARDING_KEY, startSteps, type StartStep } from '@/lib/onboarding';

export async function loadStartSteps(db: SQLiteDatabase, producing: boolean): Promise<{ steps: StartStep[]; dismissed: boolean }> {
  const [profile, checkers, items, posts, meta, backup, dismissed] = await Promise.all([
    getProfile(db).catch(() => null),
    visionCheckers(db).catch(() => []),
    getAllPoolItems(db).catch(() => []),
    getPosts(db).catch(() => []),
    getMetaConfig(db).catch(() => null),
    lastBackupAt(db).catch(() => null),
    getSetting(db, ONBOARDING_KEY).catch(() => null),
  ]);
  return {
    steps: startSteps({
      hasProfile: !!profile?.title && !!profile.phone,
      hasLogo: !!profile?.logoFile,
      hasChecker: checkers.length > 0,
      producing,
      hasPoolItems: items.length > 0,
      postCount: posts.length,
      socialConnected: !!meta,
      backedUp: !!backup,
    }),
    dismissed: dismissed === '1',
  };
}

export async function dismissStart(db: SQLiteDatabase): Promise<void> {
  await setSetting(db, ONBOARDING_KEY, '1');
}
