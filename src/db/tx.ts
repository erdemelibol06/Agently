import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Tek parça (ya hep ya hiç) veri tabanı işlemi. Telefonda ayrı bağlantıyla (exclusive) çalışır;
 * web'de bu desteklenmediği için olağan işlem kullanılır (web'de tek sekme tek bağlantı).
 */
export function exclusiveTx(db: SQLiteDatabase, fn: (txn: SQLiteDatabase) => Promise<void>): Promise<void> {
  if (Platform.OS === 'web') return db.withTransactionAsync(() => fn(db));
  return db.withExclusiveTransactionAsync(fn);
}
