# Agently sunucusu (Cloudflare Worker + D1)

Adres: https://agently.acente-b5bb8c.workers.dev (hesap: Cloudflare, Workers + D1, ücretsiz plan)

## Güvenlik
- Giriş yalnızca passkey ile (Face ID / Touch ID / Windows Hello). Şifre yok.
- İlk passkey tek kullanımlık kurulum koduyla kaydedilir (gizli değer `SETUP_CODE_HASH`, yalnızca özet). Passkey varken kurulum kodu işe yaramaz.
- 10 kurtarma kodu (yalnızca SHA-256 özeti saklanır, her biri tek kullanımlık). Kurtarma kodu 15 dakikalık, yalnızca yeni passkey ekleyebilen oturum açar.
- Oturum çerezi `__Host-agently`: HttpOnly, Secure, SameSite=Strict; veri tabanında yalnızca özeti. 30 gün kullanılmazsa, en geç 180 günde düşer.
- Telefon: web'de üretilen 10 dakikalık tek kullanımlık kodla cihaz belirteci (iptal edilebilir).
- Çerezli her yazma isteğinde Origin + `X-Agently: 1` denetimi (CSRF). Hız sınırları D1'de. Güvenlik kaydı `audit_log`.
- Uygulama dosyaları dahil her şey oturum ister; yalnızca /giris sayfası açık. CSP, HSTS, X-Frame-Options DENY, COOP/COEP.
- Gizli değerler (ileride sosyal medya ve yapay zekâ anahtarları) `MASTER_KEY` ile AES-256-GCM şifreli saklanır.
- Önizleme adresleri kapalı (`preview_urls: false`).

## Yayınlama
```
cd server && CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... ./scripts/deploy.sh
```
Web dışa aktarımı `server/web`'e yazılır, D1'e 40 KB'lık parçalarla yüklenir (`scripts/web-sql.mjs`), sürüm etkinleştirilir, eski sürüm silinir.
(Cloudflare'in Workers Assets yüklemesi bu geliştirme ortamının ağ aracısıyla çalışmadığı için dosyalar D1'de.)

## Yerel deneme
`.dev.vars` içine `MASTER_KEY` ve `SETUP_CODE_HASH` yazın; `npx wrangler d1 migrations apply agently --local`; `npx wrangler dev`.

## Eşitleme ve otomatik işler
- `/api/sync`: uygulama verisinin gzip'li anlık görüntüsü (sürüm numaralı; eski sürüme göre gönderim 409).
- `/api/media`: görseller ve videolar (D1'de 1 MB'lık parçalar, dosya başına en fazla 100 MB).
- `/api/secrets/*`: anahtarlar (AES-256-GCM). `automation_*` adları istemciye okunmaz.
- `/api/proxy`: web'in dış servislere bağlantısı (yalnızca oturumla, yalnızca https, IP/yerel adres yok, çerez iletilmez, hız sınırlı).
- Cron (5 dk): eski kayıt temizliği + Instagram aktarımı (`src/automation.ts`).
