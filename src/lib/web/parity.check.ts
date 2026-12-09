/**
 * Derleme denetimi: web sürümündeki modüller telefondakiyle aynı dışa aktarımları sunmalı
 * (Metro web'de .web.ts dosyasını seçer; tsc yalnızca telefon dosyasını görür). Çalışma zamanında kullanılmaz.
 */
import type * as MediaN from '../media';
import type * as MediaW from '../media.web';
import type * as NotifN from '../notifications';
import type * as NotifW from '../notifications.web';
import type * as SecN from '../secureStore';
import type * as SecW from '../secureStore.web';

type Same<A, B> = { [K in keyof A]: K extends keyof B ? true : false };
type AllTrue<T> = T[keyof T] extends true ? true : never;
export const mediaParity: AllTrue<Same<typeof MediaN, typeof MediaW>> = true;
export const secParity: AllTrue<Same<typeof SecN, typeof SecW>> = true;
export const notifParity: AllTrue<Same<Omit<typeof NotifN, 'Notifications'>, typeof NotifW>> = true;
import type * as BackN from '../../features/backup/backupService';
import type * as BackW from '../../features/backup/backupService.web';
export const backupParity: AllTrue<Same<typeof BackN, typeof BackW>> = true;
