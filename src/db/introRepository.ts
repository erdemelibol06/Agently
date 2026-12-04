import type { SQLiteDatabase } from 'expo-sqlite';
import { nextMainId } from '../lib/intro';

/** Intro kütüphanesi. Yalnızca dosya adları tutulur; kişisel veri yoktur. */

export type IntroKind = 'image' | 'video';

export interface Intro {
  id: number;
  kind: IntroKind;
  /** Gösterilen/kaydedilen dosya (şablonlu 1080×1920 JPEG ya da video). */
  fileName: string;
  /** Şablon basılmamış arka plan (yeniden çizim için). */
  sourceFile: string | null;
  layout: string | null;
  providerName: string | null;
  durationMs: number | null;
  isMain: boolean;
  createdAt: string;
}

interface Row {
  id: number;
  kind: IntroKind;
  file_name: string;
  source_file: string | null;
  layout: string | null;
  provider_name: string | null;
  duration_ms: number | null;
  is_main: number;
  created_at: string;
}

const map = (r: Row): Intro => ({
  id: r.id,
  kind: r.kind,
  fileName: r.file_name,
  sourceFile: r.source_file,
  layout: r.layout,
  providerName: r.provider_name,
  durationMs: r.duration_ms,
  isMain: r.is_main === 1,
  createdAt: r.created_at,
});

export async function getIntros(db: SQLiteDatabase): Promise<Intro[]> {
  const rows = await db.getAllAsync<Row>('SELECT * FROM intros ORDER BY is_main DESC, id DESC');
  return rows.map(map);
}

export async function getMainIntro(db: SQLiteDatabase): Promise<Intro | null> {
  const r = await db.getFirstAsync<Row>('SELECT * FROM intros WHERE is_main = 1 LIMIT 1');
  return r ? map(r) : null;
}

export async function addIntro(db: SQLiteDatabase, i: Omit<Intro, 'id' | 'isMain' | 'createdAt'>): Promise<number> {
  const hasMain = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM intros WHERE is_main = 1');
  const res = await db.runAsync(
    'INSERT INTO intros (kind, file_name, source_file, layout, provider_name, duration_ms, is_main, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    i.kind,
    i.fileName,
    i.sourceFile,
    i.layout,
    i.providerName,
    i.durationMs,
    hasMain && hasMain.n > 0 ? 0 : 1,
    new Date().toISOString(),
  );
  return res.lastInsertRowId;
}

export async function setMainIntro(db: SQLiteDatabase, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE intros SET is_main = 0');
    await db.runAsync('UPDATE intros SET is_main = 1 WHERE id = ?', id);
  });
}

/** Siler; silinen ana introysa yerine en yenisi ana olur. Silinen dosya adlarını döndürür. */
export async function removeIntro(db: SQLiteDatabase, id: number): Promise<string[]> {
  const all = await getIntros(db);
  const target = all.find((i) => i.id === id);
  if (!target) return [];
  const main = nextMainId(all, id);
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM intros WHERE id = ?', id);
    if (main !== null) {
      await db.runAsync('UPDATE intros SET is_main = 0');
      await db.runAsync('UPDATE intros SET is_main = 1 WHERE id = ?', main);
    }
  });
  return [target.fileName, target.sourceFile].filter((x): x is string => !!x);
}
