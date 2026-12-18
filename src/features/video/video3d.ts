import type { SQLiteDatabase } from 'expo-sqlite';
import type { Occurrence } from '@/lib/calendar/engine';

/** Bu gün için 3D video var mı (yalnızca web; 3D sahnesi olan ürün günleri). */
export function has3dVideo(o: Pick<Occurrence, 'dayId'>): boolean {
  void o;
  return false;
}

/** iPhone/Android uygulamasında 3D video yok (yalnızca web sürümünde). */
export async function make3dVideo(_db: SQLiteDatabase, _o: Occurrence): Promise<number> {
  throw new Error('3D video yalnızca web sürümünde üretilir.');
}
