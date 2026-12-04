import { Alert } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Post } from '@/db/contentRepository';
import { markShared } from './postService';

/** Paylaşım menüsü kapanınca sorulur; uygulama paylaşımın gerçekten yapıldığını bilemez. */
export function confirmShared(db: SQLiteDatabase, p: Post, after: () => void) {
  Alert.alert('Paylaştınız mı?', 'Paylaştıysanız içerik “Paylaşıldı” olarak işaretlenir ve bildirimi kaldırılır.', [
    { text: 'Henüz değil', style: 'cancel' },
    {
      text: 'Paylaştım',
      onPress: async () => {
        await markShared(db, p.id, true);
        after();
      },
    },
  ]);
}
