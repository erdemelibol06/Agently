import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildChecks, healthReport, problems, scrub, type HealthInput, type ServerHealth } from '../src/lib/health';
import { HELP_CATEGORIES, HELP_TOPICS, searchHelp } from '../src/lib/helpTopics';

const NOW = Date.UTC(2026, 11, 16, 12, 0);
const server = (p: Partial<ServerHealth> = {}): ServerHealth => ({
  serverTime: NOW,
  cronLast: NOW - 3 * 60_000,
  release: 'r1',
  sync: { version: 3, updatedAt: NOW - 60_000, device: 'Web' },
  media: { count: 10, bytes: 1000, deletedCount: 0 },
  backups: { count: 2, lastAuto: NOW - 86_400_000, last: { at: NOW, ok: true, message: 'ok' } },
  instagram: { last: { at: NOW, ok: true, message: 'Aktarılacak yeni gönderi yok' } },
  facebook: { at: NOW, valid: true, expiresAt: 0, dataAccessExpiresAt: NOW + 60 * 86_400_000, error: null },
  push: { devices: [] },
  storage: { bytes: 50 * 1024 * 1024, limitBytes: 5 * 1024 ** 3 },
  errors: [],
  ...p,
});
const input = (p: Partial<HealthInput> = {}): HealthInput => ({
  now: NOW,
  web: true,
  paired: true,
  server: server(),
  serverError: null,
  syncError: null,
  meta: { pageName: 'Acente', igId: '1', igUsername: 'acente', autoFacebook: true },
  localFb: null,
  linkedin: null,
  aiKeyProviders: 1,
  emptyDays: [],
  emptySoon: [],
  localBackupDays: null,
  push: { standalone: true, ios: true, registered: true, blocker: null },
  security: { passkeys: 2, recoveryLeft: 8 },
  ...p,
});

test('her şey yolundaysa sorun yok', () => {
  assert.deepEqual(problems(buildChecks(input())), []);
});

test('Facebook anahtarı süresi dolmuşsa hata ve çözüm ekranı', () => {
  const c = buildChecks(input({ server: server({ facebook: { at: NOW, valid: false, expiresAt: null, dataAccessExpiresAt: null, error: 'x' }, instagram: { last: { at: NOW, ok: false, message: 'Facebook okunamadı: Error validating access token: Session has expired' } } }) }));
  const fb = c.find((x) => x.id === 'facebook')!;
  assert.equal(fb.level, 'error');
  assert.equal(fb.action?.route, '/sosyal/facebook');
  // Instagram ayrıca hata vermez (aynı sebep)
  assert.notEqual(c.find((x) => x.id === 'instagram')?.level, 'error');
});

test('Instagram aktarım hatası: şimdi dene düğmesi', () => {
  const c = buildChecks(input({ server: server({ instagram: { last: { at: NOW, ok: false, message: 'Bir gönderi aktarılamadı: görsel işlenemedi' } } }) }));
  const ig = c.find((x) => x.id === 'instagram')!;
  assert.equal(ig.level, 'error');
  assert.equal(ig.fix, 'ig-run');
});

test('sunucu zamanlayıcısı durmuşsa, yedek eskiyse, boş gün ve güvenlik uyarıları', () => {
  const c = buildChecks(
    input({
      server: server({ cronLast: NOW - 2 * 3600_000, backups: { count: 1, lastAuto: NOW - 10 * 86_400_000, last: null } }),
      emptySoon: ['2026-12-17'],
      emptyDays: ['2026-12-17', '2026-12-20'],
      security: { passkeys: 1, recoveryLeft: 8 },
      aiKeyProviders: 0,
      push: { standalone: false, ios: true, registered: null, blocker: 'ios-install' },
    }),
  );
  const lv = Object.fromEntries(c.map((x) => [x.id, x.level]));
  assert.equal(lv.server, 'error');
  assert.equal(lv.backup, 'warn');
  assert.equal(lv.plan, 'warn');
  assert.equal(lv.security, 'warn');
  assert.equal(lv.ai, 'warn');
  assert.equal(lv.push, 'warn');
});

test('telefon web\'e bağlı değilse sunucu denetimleri yerine bağlama önerisi ve yerel yedek', () => {
  const c = buildChecks(input({ web: false, paired: false, server: null, push: null, security: null, localBackupDays: 30 }));
  assert.equal(c.find((x) => x.id === 'sync')?.action?.route, '/esitleme');
  assert.equal(c.find((x) => x.id === 'backup')?.level, 'warn');
  assert.equal(c.find((x) => x.id === 'server'), undefined);
});

test('rapor ve hata kaydı anahtar içermez', () => {
  assert.equal(scrub('hata access_token=EAAB123456789012345678901234 son'), 'hata access_token=*** son');
  assert.equal(scrub('Bearer abcdefghijklmnop'), 'Bearer ***');
  assert.match(scrub('key AIzaSyA1234567890abcdefghij bitti'), /\*\*\*/);
  const r = healthReport(buildChecks(input()), server({ errors: [{ at: NOW, device: 'iPhone', place: 'x', message: 'token=EAAB12345678901234567890123' }] }), NOW);
  assert.ok(!r.includes('EAAB1234'));
  assert.match(r, /Agently durum raporu/);
});

test('yardım konuları: kategoriler geçerli ve her çözüm ekranı uygulamada var', () => {
  const app = join(__dirname, '..', 'src', 'app');
  const files = new Set<string>();
  const walk = (d: string, prefix: string) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      if (f.isDirectory()) walk(join(d, f.name), f.name.startsWith('(') ? prefix : `${prefix}/${f.name}`);
      else if (/\.tsx$/.test(f.name) && !f.name.startsWith('_')) files.add(`${prefix}/${f.name.replace(/\.tsx$/, '')}`.replace(/\/index$/, '') || '/');
    }
  };
  walk(app, '');
  const exists = (route: string) => {
    const path = route.split('?')[0];
    if (files.has(path)) return true;
    // dinamik bölüm: /ayarlar/yapay-zeka → /ayarlar/[section]
    const parts = path.split('/');
    return [...files].some((f) => {
      const fp = f.split('/');
      return fp.length === parts.length && fp.every((x, i) => x === parts[i] || /^\[.+\]$/.test(x));
    });
  };
  assert.ok(existsSync(app));
  for (const t of HELP_TOPICS) {
    assert.ok((HELP_CATEGORIES as readonly string[]).includes(t.category), t.id);
    if (t.route) assert.ok(exists(t.route), `${t.id}: ${t.route} yok`);
    for (const s of t.steps) assert.ok(!/(en ucuz|kesin ödeme|garanti)/i.test(s), t.id);
  }
  for (const c of buildChecks(input({ web: false, paired: false, server: null, meta: null, linkedin: { name: 'x', daysLeft: -1 }, emptySoon: ['a'], emptyDays: ['a'] }))) {
    if (c.action) assert.ok(exists(c.action.route), `${c.id}: ${c.action.route} yok`);
  }
});

test('yardım araması', () => {
  assert.ok(searchHelp('instagram gitmedi').some((t) => t.id === 'ig-gitmedi'));
  assert.ok(searchHelp('BİLDİRİM').some((t) => t.id === 'bildirim-gelmiyor'));
  assert.ok(searchHelp('yapay zeka').some((t) => t.id === 'ai-anahtar'));
  assert.equal(searchHelp('').length, HELP_TOPICS.length);
});
