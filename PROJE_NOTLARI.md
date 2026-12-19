> **Kullanıcı kararı (19.12.2026): Telefon uygulaması (iOS/TestFlight, Android APK) tamamen askıda.** Kullanıcı Agently'yi web'den ve masaüstüne eklediği kısayoldan kullanıyor. TestFlight/APK derlemesi, "telefona gelmesi için yeni sürüm gerekir" gibi hatırlatmalar ya da sorular yapılmaz; yeni özellikler web'e göre yapılır ve denetlenir. (Native kod silinmedi, yalnızca bakım/derleme yapılmıyor.)

# Agently – Proje Notları

Sunucusuz, yalnızca iPhone'da çalışan sosyal medya içerik uygulaması.
React Native + Expo (SDK 58) + TypeScript, veri tabanı telefonda SQLite.

## Durum

| Adım | Konu | Durum |
|---|---|---|
| 1 | Proje iskeleti, profil, kurulum sihirbazı | Tamamlandı, telefonda onaylandı |
| 2 | Önemli gün takvimi, Yaklaşan Paylaşımlar | Tamamlandı, telefonda onaylandı |
| 3 | Yapay zekâ model yöneticisi | Tamamlandı, telefonda onaylandı |
| 4 | Görsel üretimi, İçerik Havuzu, 3 alternatif, Yenile | Tamamlandı, telefonda deneme bekliyor |
| 5 | Şablonlar ve görsellere uygulanması | Tamamlandı, telefonda deneme bekliyor |
| 6 | Metin ve hashtag üretimi, Düzenle ve onay akışı | Tamamlandı, telefonda deneme bekliyor |
| 7 | Sigorta Sözlüğü | Tamamlandı, telefonda deneme bekliyor |
| 8 | Kaynak güncelleme (SEDDK, TSB) ve aylık bildirim | Tamamlandı, telefonda deneme bekliyor |
| 9 | Paylaşıma Hazır ve zamanlı bildirim | Tamamlandı, telefonda deneme bekliyor |
| 10 | Intro bölümü (Erdem'in kararıyla kaldırıldı; yerine "Video hazırla") | Kaldırıldı |
| 11 | TestFlight dağıtımı ve arkadaş kopyaları | Hazırlandı; Apple Developer hesabıyla derleme bekliyor (`TESTFLIGHT.md`) |

Onaylı ekran taslakları (Ana ekran, İçerik Havuzu, Paylaşıma Hazır):
https://claude.ai/artifact/42Nmsv3s6WTFfVAxJ4hvyA

## Klasör yapısı

- `src/app/` – Ekranlar (Expo Router). `(tabs)/` alt menüdeki 4 sekme: Anasayfa, Havuz, İçerik (rota adı `studyo`), Ayarlar (Hazır sekmesi Havuz'un Onaylandı bölümüne taşındı).
  `setup.tsx` kurulum sihirbazı, `ayarlar/[section].tsx` profil bölümlerinin Ayarlar'daki hâli.
- `src/theme/tokens.ts` – **Tek tema dosyası**: renk (açık/koyu), yazı, boşluk, köşe. Ekranlarda sabit renk/boyut yazılmaz.
- `src/components/` – Ortak bileşenler (AppText, Button, Card, TextField, Screen, ListRow, EmptyState, Icon …).
- `src/features/profile/` – Profil bölümleri. Her bölüm hem sihirbazda hem Ayarlar'da aynı formla açılır (`sections.tsx`).
- `src/features/setup/` – Sihirbaz ve kurulum durumu.
- `src/db/` – SQLite şeması (`migrations.ts`, sürüm `PRAGMA user_version`) ve sorgular (`repositories.ts`).
- `src/lib/media.ts` – Seçilen görseller uygulamanın belge klasörüne kopyalanır; veri tabanında yalnızca dosya adı tutulur.
- `src/lib/secrets.ts` – Yapay zekâ anahtarları iPhone Keychain'de (expo-secure-store), veri tabanında değil.
- `src/config/aiModels.json` – Yapay zekâ ve stok sağlayıcıları, modeller, günlük sınırlar, varsayılan sıra; kod değişmeden güncellenebilir.
- `src/lib/ai/` – React'ten bağımsız yapay zekâ katmanı (kota, sıralı geçiş, bağlantılar, istem metinleri). `src/features/ai/` ekranlara bağlayan servis.

## Önemli gün takvimi (2. adım)

- Liste: `src/config/ozelGunler.json`. Kural türleri: `fixed`, `range`, `nthWeekday`, `weekStartingNthWeekday`, `table` (+ isteğe bağlı `fallback`).
- Dini günler Diyanet takviminden yıl yıl `table` içine yazılır. Şu an Aralık 2026 – 2028 var; 2028 kandilleri ve Kadir Gecesi `estimated`. **Her yıl sonunda yeni yıl eklenmeli.**
- Sigorta Haftası (TSB) her yıl değişir: 2025 = 29 Eylül–5 Ekim, 2026 = 5–11 Ekim. Tabloda olmayan yıllarda Ekim'in ilk pazartesisinden başlayan hafta "tahmini" olarak gösterilir; TSB duyurusu gelince tabloya eklenmeli.
- Tarih motoru: `src/lib/calendar/engine.ts` (React'ten bağımsız). Testler: `npm test` (`tests/calendar.test.ts`).
- Veri tabanı v2: `day_prefs` (kapatılan günler), `custom_days` (acenteye özel günler, kimlik `ozel-<id>`).
- Ekranlar: Takvim sekmesi (7 gün / 15 gün / 1 ay), `gun/[id]` detay, `gun/yeni` özel gün ekleme, `gunler` tüm günler ve aç/kapa.
- Anma günleri (`tone: solemn`) için içerikler ağırbaşlı olacak, tanıtım içermeyecek (4. ve 6. adımda uygulanacak).

## Yapay zekâ model yöneticisi (3. adım)

- Yalnızca ücretsiz hizmetler. Her kullanıcı kendi ücretsiz hesabını açıp anahtarını girer; anahtarlar Keychain'de, yalnızca o cihazda.
- Görsel sırası: Cloudflare Workers AI (FLUX) → Google Gemini → Pollinations (deneysel, kapalı) → Pexels → Pixabay.
- Metin sırası: Groq → Google Gemini → OpenRouter (ücretsiz modeller) → Mistral (deneysel, kapalı).
- Unsplash Erdem'in kararıyla çıkarıldı (05.12.2026'da tekrar soruldu: eklenmeyecek). Claude görsel üretemediği için sağlayıcı değil.
- **Ücretli görsel modelleri (Erdem'in isteğiyle, isteğe bağlı):** OpenAI GPT Image, Nano Banana Pro (Gemini, aynı anahtar ve faturalandırma), FLUX.2 Pro (BFL, kuyruk ve sorgu), Ideogram 3.0, Recraft, Stable Image Ultra, Grok Imagine (xAI), fal.ai (model seçmeli).
  - Hepsi `paid: true`, varsayılan kapalı. Sırada ücretsiz yapay zekâ modellerinden sonra, stok fotoğraflardan önce gelir; kullanıcı sırayı değiştirebilir.
  - Günlük 20 görsel sınırı var (beklenmedik fatura çıkmasın).
  - Her birinde isteğe bağlı "Model adı" alanı var, çünkü model adları sık değişiyor. Belgelere bu ortamdan ulaşılamadı; adresler ve model adları arama sonuçlarından alındı. Canlı deneme yapılmadı.
  - Sözlük, metin ve diğer işler yine yalnızca ücretsiz modellerle yapılır.
- Kota: veri tabanı v3 `ai_usage` tablosu; günlük/saatlik sayaç, 429 gelince sağlayıcı sıfırlanma saatine kadar atlanır (Gemini Pasifik saatiyle, diğerleri UTC).
- Ağ ve anahtar hataları kotadan düşmez; diğer hatalar düşer.
- Ekranlar: Ayarlar > Yapay zekâ modelleri (sıra, durum), `ai/[provider]` (anahtar alma rehberi, kaydet, test et, sil), `ai/deneme` (örnek metin/görsel), Takvim'de görsel kota etiketi.
- **Görsel–konu uyumu:** Listedeki her günün `ozelGunler.json` içinde elle yazılmış İngilizce sahnesi (`visual.scene`) ve stok kelimeleri (`visual.stock`) var; bu günlerde yapay zekâya tarif sorulmaz. Yeni gün eklenirken `visual` de yazılmalı (test zorunlu tutar). Tariflerde ülke/şehir adı geçmez ("Turkey" yazınca cami/İstanbul görselleri geliyordu). Dini olmayan günlerde dini yapı/simge, milli olmayan günlerde bayrak içeren tarif ve stok sonucu elenir. Acenteye özel günlerde tarifi yapay zekâ yazar, aykırıysa güvenli genel sahne kullanılır.
- Yasaklı ifadeler `src/lib/ai/prompts.ts` içinde (`BANNED_PATTERNS`); hem isteme yazılır hem üretilen metin taranır.
- **4. adımda yapıldı:** Havuz'a "Dışarıdan görsel ekle" düğmesi (ChatGPT / Gemini / Copilot uygulamalarında ücretsiz üretilen görsel için hazır istem metni + galeriden seçme). Bu görsellere de logo, telefon ve yazılar şablonla (5. adım) basılacak. 3 alternatif farklı kaynaklardan karışık gelebilir; stok görsellerde kaynak/fotoğrafçı bilgisi saklanır.

## Görsel üretimi ve İçerik Havuzu (4. adım)

- Erdem'in kararları: üretim her zaman **önümüzdeki 30 gün** için (Takvim'deki 7/15/30 seçimi yalnızca listeyi etkiler); **3 alternatifin üçü de yapay zekâ**, yapay zekâ kotası biterse stok fotoğraf (sağlayıcı sırası bunu zaten sağlar).
- Takvim'deki "Görselleri hazırla" kartı üretimi başlatır/duraklatır (`app_settings.pool_auto`). Uygulama açıkken sürer; açılışta kaldığı yerden devam eder. Kota dolunca en erken yenilenen hizmetin saatine kadar bekler.
- Üç alternatif aynı sahnenin üç tarzı: fotoğraf gerçekçi, sade çizim, yumuşak 3D (`IMAGE_STYLES`).
- Veri tabanı v4: `pool_items` (görseller, kaynak, fotoğrafçı, seçildi), `pool_days` (gün bazında `pending`/`done`), `pool_rejected` (kaldırılan stok görsellerin adresi; bir daha gelmez).
- Kaldırılan görsel yeniden üretilmez; Yenile o günün tüm görsellerini silip 3 yenisini öncelikli üretir. Aynı gün iki kez hiçbir hizmetten görsel alınamazsa atlanır.
- Tarihi geçen ve seçilmemiş görseller otomatik silinir.
- Kuyruk mantığı `src/lib/pool/plan.ts` (testler `tests/pool.test.ts`), çalıştırıcı `src/features/pool/engine.ts`.
- "Dışarıdan görsel ekle" (`disaridan-gorsel`): hazır istem kopyalanır, ChatGPT/Gemini/Copilot açılır, galeriden seçilen görsel 4:5 kırpılıp eklenir.

## Şablonlar (5. adım)

- 4 şablon (`src/lib/templates/templates.ts`): Alt bant, Alt kart, Çerçeve, Sade. Varsayılan şablon ve görünecek öğeler (logo, telefon, web, başlık) Ayarlar > Şablonlar'da; Havuz'da her görsel için ayrı şablon seçilebilir (`pool_items.template`, veri tabanı v5).
- Çizim: `src/features/templates/PostCanvas.tsx`. Renkler profildeki kurumsal renklerden, yazı stili profildeki yazı stilinden gelir; zemine göre okunaklı yazı rengi otomatik seçilir.
- Başlık = gün adı + tebrik cümlesi (`ozelGunler.json` → `greeting`). Anma günlerinde "Saygıyla anıyoruz"; farkındalık günlerinde (kanser, deprem haftası…) tebrik yok.
- Dışa aktarım: `ExportProvider` şablonlu görseli ekranların arkasında görünmeden çizip 1080×1350 JPEG olarak kaydeder (react-native-view-shot). 6. adımdaki onayda kullanılır.
- Şimdilik yalnızca 4:5 gönderi biçimi var; hikâye (9:16) gerekirse sonra eklenebilir.

## Metin, hashtag ve onay (6. adım)

- Metin gün bazında tek (üç alternatif aynı metni kullanır): `pool_texts` (veri tabanı v6). Üretim kuyruğu görsellerden sonra metni de yazar; metin hizmeti yoksa görsel üretimi durmaz, Havuz'da "Metni yaz" çıkar.
- Yasaklı ifade çıkarsa metin en fazla iki kez yeniden istenir; yine çıkarsa Havuz'da uyarı görünür ve onay düğmesi kapanır.
- Anma, milli ve dini günlerde satış/ürün ifadesi yasak (istemde) ve sigorta ürünü hashtag'i eklenmez (`src/lib/hashtags.ts`, testler `tests/hashtags.test.ts`).
- Hashtag sırası: güne özel (`ozelGunler.json` → `tags`) → konuya göre ürün etiketleri → sabit etiketler → acente adı → yerel etiketler. Ayarlar > Hashtagler.
- Düzenle (`metin-duzenle`): metin, hashtagler, görsel başlığı ve alt başlığı. Düzenlenen hashtag/başlık "Metni Yenile"de korunur.
- "Bunu seç ve onayla": şablonlu görsel 1080×1350 kaydedilir → `posts` tablosuna (Paylaşıma Hazır) geçer; varsayılan saat özel günün ilk günü 10.00 (geçtiyse 15 dk sonrası). Günün diğer alternatifleri silinir.

## Sigorta Sözlüğü (7. adım)

- Terimler `src/config/sigortaSozlugu.json` (72 terim; açıklama, kaynak genel şart, görsel sahnesi). Sıra = seri sırası.
- Takvime yerleşim `src/lib/glossary.ts`: seçilen hafta günü, her hafta ya da iki haftada bir. Hangi tarihe hangi terim düştüğü `glossary_slots` tablosunda (veri tabanı v7) saklanır; atanmış tarih değişmez, yeni tarihlere sıradaki kullanılmamış terim gelir.
- Tüm ekranlar günleri `src/features/calendar/occurrences.ts` → `loadOccurrences` ile alır (özel günler + acenteye özel + sözlük).
- Sözlük metni yapay zekâ kullanmaz: açıklama + kaynak + acente imzası. Görsel üretimi diğer günlerle aynı.
- Not: Ortamdan TSB/SEDDK'ya erişilemediği için liste genel şartlardaki standart tanımlardan hazırlandı; onay Havuz'da.

## Kaynak güncelleme (8. adım)

- Kaynak listesi `src/config/kaynaklar.json` (adres değişirse yalnızca bu dosya). Tarama telefondan yapılır (`src/features/sources/sourceService.ts`); bağlantı ayıklama `src/lib/sources.ts` (testler `tests/sources.test.ts`), belirli bir HTML yapısına bağlı değildir.
- Veri tabanı v8: `source_items` (belge adresi, başlık, ilk görülme, yeni mi), `source_scans` (kaynak bazında son tarama).
- İlk taramada bulunanlar "yeni" sayılmaz; sonraki taramalarda yeni çıkanlar işaretlenir.
- Aylık bildirim: her ayın 1'i 12.00 (`src/lib/notifications.ts`). Bildirime dokununca `data.url` açılır (`NotificationBridge`).
- Belgeler metin üretimine verilmez (yalnızca başlık okunabildiği için yanlış bilgi riski).

## Paylaşıma Hazır (9. adım)

- Onaylanan içerik `posts` tablosunda (görsel dosya adı, metin, hashtag, `scheduled_at` yerel saat "YYYY-MM-DDTHH:MM", durum ready/shared).
- Onayda yerel bildirim kurulur (`paylasim-<id>`); saat değişince yeniden kurulur, silince/paylaşılınca iptal edilir. Uygulama her açılışta bildirimleri veri tabanıyla eşitler (`resyncReminders`).
- Paylaş: metin + hashtag panoya kopyalanır, iOS paylaşım menüsü görselle açılır (Instagram/Facebook API'si kullanılmaz). Dönüşte "Paylaştınız mı?" sorulur.
- Silinen içeriğin günü Havuz'da yeniden "Sırada"ya döner.

## Intro (10. adım): kaldırıldı

- Erdem'in kararıyla intro bölümü, ekranı, servisi ve testleri silindi. Eski kurulumlardaki `intros` tablosu veri tabanında boş durur (silinmedi, zararı yok).
- Yerine **Stüdyo > Video hazırla** (`src/app/video.tsx`) geldi, aşağıya bakın.

## TestFlight (11. adım)

- `eas.json`: development / preview / production profilleri; sürüm numarası EAS'te tutulur ve her derlemede artar.
- `app.json`: ikon ve açılış görseli Agently'nin kendi simgesi (`assets/`), izin metinleri Türkçe, `ITSAppUsesNonExemptEncryption: false`.
- Adım adım rehber: `TESTFLIGHT.md`. Uygulamada acenteye ait sabit bilgi yoktur; her kullanıcı sihirbazla kendi profilini girer.

## Plan eksiklerinin tamamlanması

- Veri tabanı v10: `pool_days.avoid_provider` (kaldırılan görselin yerine başka sağlayıcı: `RunOptions.demote`), `posts.story_file` (hikâye 1080×1920, `StoryCanvas`), `posts.agenda_tags` (gündem etiketleri; `scheduleAgendaReminder` 24 saat önce, `src/features/ready/agenda.ts` öneri).
- Hashtag: en fazla 5 (`MAX_TOTAL_TAGS=5`, Instagram sınırı; ayar 3/4/5), gündem etiketi 1 (`MAX_AGENDA_TAGS`). Sıra `arrange`: güne özel 2 (tarih biçimli "#24Kasım" sonra) → sabit → konu (sigorta ürünü, `TOPICS`) → konum (1) → acente adı → ikinci konu → diğerleri. Genel dolgu etiketi (`FILLER`) artık eklenmez. Eski içerikler `reduceTags` ile indirilir (`features/content/hashtagMigration.ts`, bir kez, bayrak `hashtags_v5`; paylaşılmamış içerikler + havuz metinleri). `suggestLocalTags` (adresten konum), `mergeTags`; paylaşım metni `src/lib/caption.ts`. Testler `tests/hashtags.test.ts`.
- Dışarıdan görsel ekranında albümden seçme kaldırıldı (albümler kaldırıldığı için); örnek içerikler de albüm fotoğrafı kullanmaz.
- Web üzerinde Playwright ile duman testi yapıldı (geçici kopyada; `expo-secure-store` ve `expo-notifications` web'de taklit edildi, `withExclusiveTransactionAsync` web'de desteklenmediği için yalnızca o kopyada değiştirildi). Projede web desteği yoktur, yalnızca iPhone hedeflenir.

## Premium şablonlar

- `TemplateId`: modern `gradyan`, `cam`, `dinamik`, `editoryal`; klasik `bant`, `kart`, `cerceve`, `kose`. `TEMPLATE_PREFS_VERSION = 2`: eski kayıtlar modern varsayılana geçer.
- `BrandLogo` (PostCanvas): logo `Brand.logoAspect` oranıyla (useBrand `Image.loadAsync`), isteğe bağlı dar `logoPlate` zemini; logo yoksa acente adı yazı olarak.
- `Headline.eyebrow` = `dateEyebrow(start)`; `TemplatePrefs.showDate`.
- Görsel istemleri: `IMAGE_STYLES` (3 stil) + `QUALITY` (`src/lib/ai/prompts.ts`); stil metinlerinde "flag" ve dini kelimeler geçmemeli (`briefViolations` tüm istemi tarar).

## Video, şehir günleri, gerçek fotoğraf, gündem

- Veri tabanı v11: `pool_items.kind/thumb_file`, `posts.kind/thumb_file` (hazır video; küçük resim `expo-video-thumbnails`), `trends` tablosu, "Atatürk ve Milli Günler" albümü.
- `DayVisual.photo` (stok öncelikli aramalar, `RunOptions.prefer`), `album` (engine `addAlbumPhoto`, kaynak `album`), `places` (tidy'de korunan yer adları). `DayDefinition.city` + `src/lib/calendar/cities.ts` (`effectiveDisabled`, `loadDisabled`).
- Gündem: `src/lib/trends.ts` (içe aktarma yok; hem uygulama hem `scripts/gundem-bildirim.mjs` kullanır), `src/features/trends/trendService.ts`, `src/app/gundem.tsx`. GitHub Actions `.github/workflows/gundem.yml` (saatlik, durum `actions/cache`), Expo push; kurulum `GUNDEM.md`.

## Sigorta ürünleri
- Bilgi tabanı `src/config/sigortaUrunleri.json` (18 ürün, konu başına bilgi; her ürünün `source` genel şartı/kanunu, `match` mevzuat eşleme ifadesi). Yıllık değişen rakamlar (limit, oran, süre) bilerek yazılmadı. Saf mantık `src/lib/products.ts` (test: `tests/products.test.ts`), servis `src/features/products/productService.ts`.
- Ürün içerikleri gün kimliği `urun-<ürün>.<konu>` ile normal Havuz/onay akışından geçer. Planlanan günler `product_slots` tablosunda (migrasyon v12; `origin` manual|seri, `skipped`). Haftalık seri varsayılan açık (Pazartesi), ayar `product_series`.
- Metin `contentService.writeProductText`: yalnızca bilgilerle yazdırılır, `checkProductText` ile kaynakta olmayan rakam ve kesin vaat aranır; paylaşım metninde kaynak satırı olmaz (`stripSource`, sözlük metninde de yok); yapay zekâ yoksa bilgi metni kullanılır.
- Mevzuat bağlantısı: Kaynak güncelleme taramasındaki (TSB/SEDDK) yeni başlıklar `productAlerts` ile ürüne eşlenir; ilk tarama taban sayılır, "Kontrol ettim" tarihi `product_source_ack` ayarında. Ekranlar: `src/app/urunler/index.tsx`, `src/app/urunler/[id].tsx`, Havuz'da "Kaynak kontrolü" kartı.
- Ürün yönetimi (v13): `user_products` tablosu kullanıcının eklediği ürünleri ve hazır ürünlerin düzenlenmiş kopyalarını (aynı kimlik) tutar; `product_hidden` ayarı paylaşım dışı ürünler (başlangıçta `koltuk`). Birleştirme `mergeProducts`, eşzamanlı erişim için `productService.loadProducts` önbelleği. Düzenleme ekranı `src/app/urunler/duzenle.tsx` (`?id=` düzenle, `?from=` benzerini oluştur). "Mesleki sorumluluk" grubu: genel, hekim, avukat, mali müşavir, mühendis-mimar, eczacı.
- Ürün ve sözlük görsellerinde tarih etiketi yok (`UNDATED_CATEGORIES`, templates.ts).
- Görsel çeşitliliği: ürünlerin `visual.scenes` (ek hikâyeli sahneler) ve `visual.hasarScenes` alanları; `visualFor` konuya göre seçer, `briefFromVisual` her alternatife farklı sahne verir (başlangıç gün+tarihe göre kayar). Ürünlerde yalnızca fotoğraf stilleri (`PHOTO_STYLES`). Sahneler `DayVisual.scenes` ile özel günlerde de kullanılabilir.
- Yeni görsel modelleri (aynı Cloudflare anahtarı, `keysFrom: "cloudflare"`): `cloudflare-lucid` (@cf/leonardo/lucid-origin, JSON) ve `cloudflare-flux2` (@cf/black-forest-labs/flux-2-klein-9b, çok parçalı form). Varsayılan görsel sırası: Lucid → FLUX.2 → FLUX.1 → Gemini → Pollinations → Pexels → Pixabay. Kayıtlı sıraya yeni sağlayıcılar `mergeOrder` ile varsayılan yerlerine girer. Ücretsiz günlük Cloudflare payı ortaktır; dolunca sıradakine geçilir.
- Sözlük yönetimi (v14): `user_terms` tablosu (eklenen/düzenlenen terimler), `glossary_hidden` ayarı (seriden çıkarılanlar). `occurrences.loadTerms` önbelleği, `activeTerms()`. Ekranlar `src/app/sozluk/index.tsx`, `[id].tsx`, `duzenle.tsx`.

## Kurallar

- Müşteri kişisel verisi hiçbir tabloda, dosyada veya istekte yer almaz.
- Paylaşım metinlerinde "en ucuz", "kesin ödeme", "garanti" gibi ifadeler kullanılmaz.
- Arayüz dili Türkçe.
- Her adım tek tek yapılır; Erdem telefonda onaylamadan sonraki adıma geçilmez.

## Sihirbaz

Sıra: Profil (Acente bilgileri → Şubeler → Sosyal medya → Kurumsal kimlik → Albümler) → Yapay zekâ → Şablonlar → Kaynaklar.
Tüm sihirbaz bölümleri Ayarlar'dan da aynı formla açılır.
Kalınan adım kaydedilir. Zorunlu alanlar: acente unvanı ve telefon.
Geliştirme sürümünde Ayarlar > Geliştirme > "Kurulum sihirbazını yeniden başlat" ile sihirbaz tekrar denenebilir.

## Çalıştırma

```bash
npm install
npx expo start
```
Telefondaki Expo Go uygulamasıyla terminaldeki QR kodu okutun (bilgisayar ve telefon aynı Wi-Fi'da olmalı).

Kontroller: `npm run typecheck`, `npm test`

## Bilinen notlar

- Windows PowerShell'de `npm` engellenirse: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- Expo Go ve Expo CLI aynı Expo hesabıyla giriş yapmış olmalı (`npx expo login`).
- `react-dom` React ile aynı sürüme sabitlendi (19.3.0); aksi halde `npm install` ERESOLVE hatası verir.
- Paketler `npx expo install` yerine Expo'nun SDK 58 uyumlu sürüm listesiyle (`expo/bundledNativeModules.json`) kuruldu.

## Bilgi kartları, telefon biçimi, video hazırlama (v15)

- Yeni şablon grubu **Bilgi kartları** (`TEMPLATE_GROUPS`): Soru-cevap (`soru`), Kontrol listesi (`liste`), İkonlu kart (`ikon`), Karusel (`karusel`).
- Havuz'da her görselin şablonu değiştirilebilir. Yeni üretilen alternatifler, günde en son seçilen şablonla gelir (`addPoolItem`). Bilgi kartı seçilince kart metni (soru, kısa cevap, 3 madde) yapay zekâyla, yalnızca ürün ya da terim bilgilerine dayanarak hazırlanır (`src/lib/templates/cards.ts`, `ensureCardExtras`). Yapay zekâ yoksa bilgilerden çıkarılır.
- Kart metinleri "Metni düzenle"de düzeltilebilir (`pool_texts.extras`, JSON). Yasaklı ifade kontrolü bu alanları da kapsar.
- Karusel onaylanınca kapak, her madde için bir sayfa ve kapanış sayfası ayrı ayrı kaydedilir (`posts.slides`). Paylaş düğmesi metni kopyalar ve sayfaları Fotoğraflar'a kaydeder. Instagram'da hepsi seçilerek tek gönderi yapılır.
- Telefon her şablonda `formatPhone` ile boşluklu yazılır ("0312 270 11 11"; +90 ve 444 numaraları da). Önünde WhatsApp simgesi var (`glyphs.tsx`).
- **Video hazırla:**
  - Takvimden bir gün ya da kendi konunuz seçilir. "Senaryo yaz", açılış yazısı, 3 sahne (her biri dikey video istemi ve ekran yazısı) ve kapanış üretir (`src/lib/video.ts`).
  - Video, ücretsiz bir dış araçta (CapCut, Canva, Meta AI…) üretilir. Expo Go'da video üretimi ya da kodlama yok, ücretsiz bir video API'si de yok.
  - "Videoyu seç ve güne ekle" videoyu o günün Havuz'una koyar; metin ve hashtag'ler hazırlanır. Kendi konu, tek seferlik özel gün olarak eklenir.
  - Düzeltme (Aralık 2026): Ayrıştırıcı "no text", "no logos", Türkiye/şehir adı geçen sahneleri tamamen reddettiği için yapay zekâ senaryosu çoğu zaman atılıp sessizce hazır kalıba düşülüyordu. Artık bu ifadeler `cleanScene` ile temizleniyor; kod bloğu ve İngilizce anahtarlar (hook/scenes/prompt/text) okunuyor; çağrı eksikse varsayılan konuyor. Okunamayan yanıtta bir kez daha (yalnız JSON) isteniyor. Yine olmazsa hazır kalıp gösteriliyor ama nedeni (`notice`: hizmet yok/kota/okunamadı) uyarı kutusunda yazıyor. "Kendi konum"da hata olursa düğme takılı kalmıyor, aynı konu için ikinci gün açılmıyor.

## Havuz'da paylaşım zamanı (v16)

- Havuz'da her günün üstünde "Paylaşım zamanı" kartı var. Saat her gün için seçilebilir (`pool_days.share_time`, boşsa 10.00).
- Sigorta ürünü içeriklerinde tarih de seçilebilir (bugünden itibaren 30 gün içinde). `moveProductContent` içeriği takvimde yeni güne taşır; görseller, metin ve saat de onunla gider. Eski gün boş kalır, seri kaymaz. Aynı konu o gün zaten planlıysa taşınmaz.
- Onaylanınca Hazır'daki zaman bu seçimden gelir (`scheduleWithTime`). Seçilen an geçmişse "şimdi + 15 dk" kullanılır.
- Sözlük ve özel günlerde tarih sabittir, yalnızca saat değişir.

## Açılış ekranı

- Sistem açılış ekranında (app.json, `splash-icon.png`) Agently simgesi var. Hemen ardından `LaunchOverlay` (`src/features/launch/`) animasyonu (yaklaşık 2 sn): marka renginde (profildeki ana renk, yoksa tema rengi) iki ince halka merkezden yayılır, acente logosu yaylanarak gelir, altında acente adı ve ince vurgu çizgisi sırayla belirir, altta küçük Agently imzası; sonunda içerik hafifçe büyüyerek solar. iPhone'da "Hareketi azalt" açıksa yalnızca sade solma.
- Logo yoksa acente adı, ad da yoksa (kurulum öncesi) büyük Agently simgesi gösteriliyor. Sistem açılış ekranı, bu ekran çizilmeye hazır olunca kapanıyor (`_layout.tsx`).

## Görsel denetimi (v17): alakasız görsel yerine görselsiz

Erdem'in kararı: "Alakasız görselle uğraşmaktansa hiç olmaması daha iyi."

- Üretilen ya da stoktan bulunan **her görsel**, Havuz'a girmeden önce görüntü okuyabilen ücretsiz bir modele gösterilir (`src/features/ai/vision.ts`, kurallar `src/lib/ai/relevance.ts`).
  - Model 0-10 arası puan, "uygun mu" kararı ve sorun listesi verir. Kabul şartı: uygun, puan en az 7, engelleyici sorun yok (yazı/logo, bozuk insan, alakasız, bayrak, dini yapı, anma gününde kutlama).
  - Denetleyiciler: Gemini (`gemini-flash-lite-latest` → `gemini-2.5-flash-lite` → `gemini-flash-latest`; Flash'ın ücretsiz günlük payı 20'ye düştü), OpenRouter'ın o an ücretsiz ve görüntü okuyan modelleri (`/models` listesinden), Mistral, Groq (Groq'un Llama 4 Scout'u Temmuz 2026'da kapandı; Qwen adları deneniyor). Çalışmayan model adı oturum boyunca atlanır.
- Elenen görsel silinir; stoksa adresi `pool_rejected`'e yazılır. Sonraki denemede başka sahne ve elenen sağlayıcı sona alınır. Bir alternatif için en fazla 3, bir gün için en fazla 7 denetim yapılır.
- Hiçbiri geçemezse gün görselsiz kalır (`pool_days.image_note = "no-match:N"`). Havuz'da "Konuya uygun görsel bulunamadı" kartı çıkar; "Yeniden dene" ve "Kendi görselimi ekle" seçenekleri var.
- Denetleyici yoksa hiç görsel üretilmez (üretim kartı "Görsel denetimi ayarlanmamış" der). Denetleyiciye ulaşılamazsa görsel alınmaz, 20 dakika sonra tekrar denenir.
- Elle sahnesi olmayan günde sahne tarifi yazılamazsa genel "aile ve ev" sahnesine düşülmez, gün görselsiz kalır (`no-brief`).
- Önceki sürümden kalan denetlenmemiş görseller (`pool_items.checked = 0`, yapay zekâ ve stok) için Havuz'da "Şimdi denetle" kartı var (`features/pool/audit.ts`). İlgisiz olanlar silinir, gün yeniden üretilir.
- Albüm ve dışarıdan eklenen görseller kullanıcının seçimi olduğu için denetlenmez. Deneme ekranı her örnek görselin denetim sonucunu gösterir.
- Canlı anahtarla denenmedi (bu ortamda anahtar yok). İstek biçimleri sahte yanıtlarla test edildi.

## Düzeltmeler (Görselleri yenile ve model sırası)

- **Görselleri yenile başka konuya geçiyordu:**
  - Sebep 1: Havuz yalnızca görseli olan günleri gösteriyordu. Yenilenen günün görselleri silinince ekran ilk güne (çoğu zaman o an üretilen Sözlük gününe) atlıyordu. Artık seçili gün (`activeKey`) görseli yokken de ekranda kalıyor ve "Sırada…" ya da "üretiliyor ve denetleniyor" yazıyor.
  - Sebep 2: Ayarlarda "Tamam"a basmak `saveGlossaryPrefs` / `saveSeriesPrefs`'i çalıştırıyordu. Bu, görseli olmayan gelecek atamaları siliyor ve iki haftada bir seçeneğinde başlangıç tarihini kaydırıyordu; yenilenen güne başka terim atanıyordu. Artık ayar değişmediyse hiçbir şeye dokunulmuyor (`samePrefs`).
- **Model sırası:**
  - Sebep 1: Kota hatası alan model gün sonuna kadar engelli kalıyordu; başarılı bir istek engeli kaldırmıyordu. Artık `recordSuccess` engeli kaldırıyor.
  - Sebep 2: Denetimde elenen görselin modeli hemen sona alınıyordu. Artık ancak aynı gün içinde iki görseli elenirse sona alınıyor.
  - Gerçek fotoğraf günlerinde stok sitelerinin öne alınması kaldırıldı; sıra her zaman kullanıcının sırası.
  - Ayarlar'da "Şu an ilk kullanılacak: X" satırı var. Üstte duran ama kapalı hizmetler için uyarı ve "Şimdi aç" düğmesi gösteriliyor. Kapalı bir hizmette Test et başarılı olursa "Açılsın mı?" diye soruluyor.

## Galeri (Stüdyo > Galeri)
- Tablo `gallery` (migration v18): file_name, thumb_file, kind, origin ('uploaded' | 'generated'), topic, provider_name, author, source_url, note, ref (UNIQUE, ör. `pool:12`). Kişisel veri yok.
- Galeri her dosyanın **kendi kopyasını** tutar (`gal-…`); Havuz'daki dosya paylaşım/yenileme/tarih geçince silinse de galeri etkilenmez. Galeriden bir güne eklerken de yeni kopya açılır (pool source `'gallery'`, `checked=1`).
- Otomatik kayıt:
  - Motor: denetimden geçen her AI/stok görseli (`generated`, ref `pool:<id>`); denetimde elenen görseller de ücret boşa gitmesin diye `note` (elenme gerekçesi) ile kaydedilir. Galeride "Uymadı" etiketiyle görünür, toplu silinebilir.
  - Dışarıdan görsel/video (disaridan-gorsel) ve Video hazırla: `uploaded`.
  - Hizmet "Test et" ve Deneme ekranındaki görseller: `generated`.
  - Galeri öncesindeki Havuz görselleri bir kez aktarılır (`backfillGallery`, ayar `gallery_backfill_v1`; motor çalışınca ve Galeri açılınca).
- Ekranlar: `galeri/index` (Tümü / Yüklenen / Oluşturulan, Fotoğraflar'dan çoklu görsel+video ekleme; `id`/`start` parametresiyle seçim modu), `galeri/[id]` (önizleme, "Bir güne ekle" — önümüzdeki 30 gün, Fotoğraflar'a kaydet, Sil). Dışarıdan görsel ekranında "Galeriden seçin" şeridi.
- Not: Galeri dosyaları kendiliğinden silinmez; yer kaplarsa kullanıcı siler.

## Görsel denetimi gevşetildi (sürekli "uymadı" sorunu)
- Sebep: Üretici ile denetleyici çelişiyordu. Sözlük sahneleri sembolik (belge, takvim, terazi, kalkan), denetleyici ise "sigortalı nesneyi/olayı açıkça göster" ve "2 saniyede konuyu anlat" istiyordu. Ayrıca serbest metin sorun listesi regex'le taranıyordu: "text", "numbers" geçen her not (plaka, belgedeki küçük yazı, hatta "no text") görseli eliyordu.
- Yeni denetim (`relevance.ts`): ölçüt "hedeflenen sahnenin ana konusu görünüyor mu ve konuya uyuyor mu". Sözlükte sembolik sahne beklenir. Sorunlar sabit listeden seçilir; yalnızca `unrelated, prominent_text, logo, watermark, deformed, flag, religious, festive` eler. Küçük/bulanık yazı `minor_text` (elemez). Eşik 7 → 6.
- İstem (`prompts.ts` compose): sahnede belge/takvim/ekran/tabela vb. varsa "okunur yazı olmasın, boş ya da bulanık" eklenir (`TEXT_PRONE`).
- İnceleme: Galeri'de her görselin istemi/stok araması saklanır (v19 `gallery.prompt`) ve ayrıntıda "Kullanılan istem" kutusunda görünür; Deneme ekranı da istemi gösterir, denetimi gerçekte kullanılan sahneyle yapar.

## Ücretli modellerde gerçek maliyet
- `aiModels.json` içinde her ücretli hizmette `pricing` (USD, görsel başına; uygulamanın gönderdiği ayarlara göre; `checkedAt` 2026-12, fiyat sayfası `url`). Hesap yardımcıları `src/lib/ai/pricing.ts` (testli).
- Değerler (Aralık 2026): OpenAI gpt-image-2.6 yüksek 1024×1536 $0,041 · Gemini 3 Pro Image 1K $0,134 · FLUX.2 pro (BFL) 1024×1280 $0,03–0,045 · Ideogram 3 Default $0,06 · Recraft V4.1 $0,035 · Stability Ultra $0,08 · Grok Imagine 2.0 $0,04–0,08 (genelde $0,06) · fal FLUX.2 pro 768×1024 $0,03.
- Hizmet ekranında anahtar alanının hemen üstünde "Gerçek maliyet" kartı (görsel başına, 10 görsel, günlük üst sınır, bugünkü tahmini harcama, fiyat sayfası). Liste rozetinde "Ücretli · $…". Fiyatlar değişirse yalnızca JSON güncellenir.

## TL fiyat, akıllı model seçimi, Zhipu CogView
- Kur: `src/lib/fx.ts` (TCMB today.xml USD döviz satış; yedek open.er-api.com, anahtarsız), `src/features/ai/fx.ts` (6 saat önbellek, ayar `fx_usd_try`; ikisi de olmazsa son bilinen kur, hiç yoksa dolar). Maliyet kartı ve liste rozeti TL (dolar parantezde). Bu ortamdan iki kur adresi de engelli; web testinde TCMB yanıtı taklit edildi.
- Akıllı sıra (varsayılan AÇIK — kullanıcı isteği; yalnızca ayar `ai_smart_image_order` = '0' ise kapalı): `image_stats` (v20) her denetim kararını sağlayıcı × konu türü (sözlük/ürün/özel gün) olarak sayar. Açıkken `smartOrder` (src/lib/ai/smartOrder.ts) geçme oranına göre sıralar; 3 denetimden az geçmişi olan model 0,5 sayılır, 0,1'lik dilimde ve eşitlikte kullanıcının sırası korunur. Sonra demote uygulanır. Ayarlarda oran tablosu ve sıfırlama var.
- Zhipu CogView-3-Flash (`zhipu-cogview`, kullanıcı isteğiyle AÇIK, sırada Gemini'nin hemen altında; mevcut kurulumlarda `FORCE_ON` ile bir kez açılıp taşınır): ücretsiz; open.bigmodel.cn OpenAI biçimli uç, 864x1152. Çin platformu, kayıt her ülkeden kabul edilmeyebilir.
- Copilot (MAI-Image-2) ve Meta AI: ücretsiz resmi API yok (Copilot API yalnızca seçili Microsoft müşterilerine; Meta Llama API 2026'da kapandı, Muse Image ücretli). Gayriresmî çerez tabanlı sarmalayıcılar kullanılmadı.

## Şablonlar 5'e indirildi + sadeleştirme
- Kalan şablonlar: Gönderi (özel günler/gündem) → `gradyan`, `cam`, `editoryal`; Bilgi kartı (ürün/sözlük) → `soru`, `karusel`.
- Kaldırılanlar `normalizeTemplateId` ile taşınır: dinamik/bant/kose → gradyan, kart → cam, cerceve → editoryal, ikon → soru, liste → karusel (kayıtlı tercihler ve havuzdaki görsel seçimleri bozulmaz).
- Yeni tercih `infoId` (varsayılan soru): ürün ve sözlük içerikleri otomatik bilgi kartıyla gelir (`effectiveTemplate`/`defaultTemplateFor`); özel günler `defaultId`. Tercih sürümü 3.
- Gradyan premium dokunuş: içte ince çerçeve çizgisi, altta telefon solda / web adresi sağda. Web adresi büyük harfte Türkçe İ'ye dönüşmesin diye `toUpperCase()`.
- Havuz: "Görseli sil" / "Günü kapat" / "İçeriği kaldır" adları ayrıldı; Kaynak kontrolü kartı yalnızca sorun varsa görünür; paylaşım zamanı açıklaması kısaldı. Stüdyo'ya Sigorta Sözlüğü satırı eklendi.

## Otomatik paylaşım (Ayarlar > Paylaşım > Otomatik paylaşım)
- Sunucusuz: uygulama doğrudan Meta Graph API'ye (v23.0) bağlanır. Kullanıcı ücretsiz bir Meta uygulaması açar, Graph API Gezgini'nde izinleri seçip anahtar alır, Erişim Anahtarı Hata Ayıklayıcısı'nda uzun süreli yapar ve yapıştırır. `/me/accounts` ile Sayfa ve bağlı Instagram işletme hesabı bulunur; süresiz Sayfa anahtarı Keychain'de (`secret_meta_page_token`), bağlantı bilgisi `social_meta` ayarında.
- Facebook Sayfası: onaylanan içerik paylaşım saatine planlanır (`published=false` + `scheduled_publish_time`), saati gelince Facebook kendisi yayınlar. Tek görsel `/photos`, karusel yayınlanmamış fotoğraflar + `/feed attached_media`, video `graph-video /videos`. 10 dakikadan yakınsa hemen yayınlanır; 30 günden uzaksa yaklaşınca kurulur. Saat, metin ya da etiket değişince eski plan silinip yeniden kurulur (`fb_sig` imzası; değişmediyse hiçbir şey yapılmaz). İçerik silinince planlı gönderi de silinir.
- Instagram işletme hesabı: Instagram planlamayı desteklemediği için paylaşım saatindeki bildirim "Instagram'da yayınla" olur, dokununca `/hazir/<id>?publish=ig` açılır ve kendiliğinden yayınlanır (bir kez; iki kez yayınlanmaz). Görsel, Sayfaya yayınlanmamış fotoğraf olarak yüklenip Facebook'un herkese açık görsel adresi Instagram'a verilir; yayından sonra geçici fotoğraf silinir. Karusel (en çok 10), isteğe bağlı hikâye. Videolar şimdilik elle. Hazır detayında "Instagram'da şimdi yayınla" düğmesi de var. Yayınlanınca içerik "Paylaşıldı" olur.
- Metinde yasak ifade varsa gönderilmez. Açıklama 30 etiket / 2200 karakterle sınırlanır.
- Gerçek cihazda doğrulanmadı: Meta'nın görsel adresini Instagram'ın kabul etmesi, uygulama oluşturma ekranındaki seçenek adları. Web testinde Meta yanıtları taklit edilerek tüm akış denendi.
- Veritabanı v21: posts tablosuna fb_post_id, fb_status, fb_error, fb_sig, ig_media_id, ig_status, ig_error, ig_permalink.

## Şablonlar 25'e çıkarıldı, açık/kapalı seçimi (Ayarlar > Şablonlar)
- Kullanıcının isteğiyle 5'e indirme geri alındı: eski 7 şablon (Dinamik, Alt bant, Alt kart, Çerçeve, Sade, Kontrol listesi, İkonlu kart) aynen geri geldi; 13 yeni şablon eklendi. Toplam 25: 19 gönderi (Gradyan, Cam panel, Dinamik, Editoryal, Alt bant, Alt kart, Çerçeve, Sade, Bölünmüş, Polaroid, Daire, Manşet, Gece, Kemer, Renk filtresi, Tebrik kartı, Vurgulu başlık, Prestij, Yan şerit) ve 6 bilgi kartı (Soru-cevap, Kontrol listesi, İkonlu kart, Karusel, Biliyor muydunuz?, Sözlük kartı).
- Her şablonun altında "Kullanılıyor/Kullanılmıyor" anahtarı, her grupta "Tümünü aç / Tümünü kapat". Varsayılan: hepsi açık. Her grupta en az bir şablon açık kalır. Varsayılan şablon kapatılırsa grubun ilk açık şablonuna geçilir; hikâye şablonu da yalnızca açıklardan seçilir.
- Havuz'daki şablon seçeneklerinde yalnızca açık şablonlar listelenir (görselde önceden seçilmiş kapalı bir şablon varsa o da görünür).
- "Her içerikte farklı şablon" (varsayılan kapalı): açıkken her içerik, açık şablonlar arasından içeriğe göre sabit bir şablonla hazırlanır (karusel hariç); Havuz önizlemesi ve onay aynı şablonu kullanır (tohum: gün kimliği + tarih).
- Tercih kaydı sürüm 4: `disabled` (kapatılan şablonlar; yeni eklenen şablonlar açık gelir) ve `variety`.

## Ürün görselleri: teminat sahneleri
- `sigortaUrunleri.json` → her ürünün `visual.coverages` listesi: ürünün teminatlarını (bilgilerdeki ve genel şarttaki) somut hasar anlarıyla gösteren sahneler. 21 üründe 84 sahne. Örnekler: Trafik: arkadan çarpma, park hâlindeki araca çarpma, bahçe duvarına çarpma, motosikletle çarpışma, olay yerinde ambulans. İMM: lüks spor araca çarpma, zincirleme kaza, birden fazla park hâlindeki araca hasar, galeri vitrinine çarpma, otobüse çarpma. Kasko: çarpma, devrilme, yanma, çalınma, çalınmaya teşebbüs, cam kırılması, sel, deprem, dolu, kötü niyetli hareketler, yolda kalma (çekici). Konut, işyeri, DASK, tarım, nakliyat, tekne, sağlık ürünleri ve meslek sorumlulukları için de ayrı sahneler. Hayat ve BES'te hasar anı olmadığı için eklenmedi.
- Seçim (`visualFor`): "Neleri kapsar?" konusunda yalnızca teminat sahneleri, sırayla: üç alternatif üç farklı teminat, sonraki hafta kaldığı yerden devam (`weekIndex` × 3, `ordered`). "Hasar anında" konusunda hasar anları ile teminat sahneleri, diğer konularda genel sahnelerle teminat sahneleri karışık.
- Her teminat sahnesine "kimse yaralı değil, kişiler arkadan ya da uzaktan" notu eklenir. Ürünlerde hasar sahnesi varsa istemdeki "iyimser atmosfer" yerine "gerçekçi, ciddi ama sakin; hasar net görünür" tonu kullanılır (`DAMAGE_SCENE`; özel günlerde değişmez).
- Metinler değişmedi: paylaşım metni yine yalnızca ürünün doğrulanmış bilgileriyle yazılır; görseldeki teminat metinde iddia edilmez. Cam kırılması ve yolda kalma (asistans) gibi poliçeye göre değişen teminatlar yalnızca görselde kullanılır.
- Ürün düzenleme ekranında (Stüdyo > Sigorta ürünleri > ürün > Düzenle / Benzer ürün / Ürün ekle) "Teminat sahneleri" alanı: her satırda teminat adı + görselde ne olsun; ekle/sil. Hazır ürünler düzenlenince kendi teminat sahneleri gelir ve değiştirilebilir. Kayıtta boş satırlar atılır, stok kelimeleri sahneden çıkarılır; adı olup sahnesi olmayan (ya da tersi) satır uyarı verir. Teminat sahnesi olmayan ürünlerde eski davranış sürer.

## Özel gün görsel sahneleri
- `src/config/ozelGunler.json`: her özel günün `visual.scenes` alanında ana sahneye ek 3 ayrıntılı sahne var (93 gün, 279 sahne). Yapay zekâ görsel isteği bu dört sahne arasında güne göre değişerek seçer; üç alternatif üç farklı sahne kullanır.
- Kurtuluş günlerinde şehir meydanı ve bayraklar, çocuk geçidi ve anıtta çelenk töreni sahneleri; dini günlerde bina içermeyen sembolik sahneler (fener, hilal, aile sofrası); anma günlerinde mum ve çiçek kullanılır.
- Gerçek fotoğraf günlerinde (Atatürk albümü vb.) stok araması yine `photo` listesinden gelir; yeni sahneler yalnızca yapay zekâ çizimi içindir.
- Yer adı temizliğinde (`tidy`) "Izmir" gibi büyük I ile başlayan adlar artık izinli yer listesine doğru eşleşir (önceden Türkçe küçük harf dönüşümü yüzünden siliniyordu).
- Gün detay ekranında (`src/app/gun/[id].tsx`) "Görsel sahneleri" kartı var: hazır ve acenteye özel her günün sahneleri düzenlenebilir, eklenip silinebilir (en fazla 8). Kayıt `app_settings` → `day_scenes` (gün kimliği → sahne listesi); mantık `src/lib/calendar/dayScenes.ts`. Kayıt varsa hazır sahnelerin yerine geçer; fotoğraf, albüm ve yer adı ayarları korunur. Hazır sahnelerle aynı liste kaydedilmez, "Hazır sahnelere dön" kaydı siler. Acenteye özel gün silinince sahneleri de silinir.

## Yedekleme ve geri yükleme
- Ekran: `src/app/yedekleme.tsx` (Ayarlar → Veriler → Yedekleme). Servis `src/features/backup/backupService.ts`, saf mantık `src/lib/backup.ts`.
- Yedek tek JSON dosyasıdır (`agently-yedek-YYYY-AA-GG.json`): tüm tablolar + isteğe bağlı medya (base64, yalnızca veri tabanında adı geçen dosyalar). Paylaşım menüsüyle "Dosyalar'a Kaydet" → iCloud Drive.
- Anahtarlar (Keychain) ve Facebook bağlantısı yedeğe girmez; `social_meta` ayarı geri yüklenmez (bu telefonda sayfa anahtarı varsa mevcut bağlantı korunur).
- Geri yükleme: dosya `File.pickFileAsync` ile seçilir, `checkBackup` denetler (daha yeni sürüm yedeği reddedilir), tek işlemde tablolar silinip yeniden yazılır, medya eklenir, uygulama `reloadAppAsync` ile yeniden başlar (bildirimler açılışta yeniden kurulur).
- Yedek alırken paylaşım menüsü artık açılmaz: önce Dosyalar'da klasör seçilir (`Directory.pickDirectoryAsync`, iCloud Drive seçilebilir), ZIP önbellekte hazırlanıp seçilen klasöre kopyalanır, önbellek kopyası silinir. Aynı adlı yedek varsa üzerine yazılmaz, ada saat eklenir. Bitince "Yedek kaydedildi" uyarısı dosya adı ve klasörle çıkar.

## Toplu hazırlama
- Ekran `src/app/toplu-hazirla.tsx` (Takvim'de "Toplu hazırla · N gün hazır" ve Havuz'da "Toplu hazırla" düğmeleri; en az 2 gün hazırsa görünür). Saf mantık `src/lib/pool/bulk.ts`, servis `src/features/pool/bulkService.ts`.
- Önümüzdeki 14 günün onaylanmamış günleri listelenir. Durumlar: Hazır, Metin yazılacak (seçilebilir); yasaklı ifade / kaynak kontrolü (Havuz'da düzeltilmeli); görsel hazırlanıyor; uygun görsel yok.
- Onay, Havuz'daki `approve` ile aynıdır: seçili (yoksa ilk) görsel, günün şablonu, hikâye sürümü, bildirim ve Facebook planı. Metin yeni yazılırsa yasaklı ifade ve kaynak denetimi yeniden yapılır; geçemeyen gün atlanır ve sebebi gösterilir. "Durdur" ile yarıda kesilebilir.

## Aylık takvim
- Ekran `src/app/takvim.tsx` (Takvim başlığındaki takvim simgesi). Saf mantık `src/lib/calendar/month.ts`.
- Noktalar: mavi planlı, yeşil paylaşıldı, gri hazırlanmamış özel gün (geçmiş günlerde gösterilmez), turuncu aynı gün iki paylaşım. Altta seçili günün listesi; ay içindeki kalabalık ve boş günler için not.

## Metin tonu
- Ayarlar → Şablonlar → Metin tonu (`src/features/profile/ToneSection.tsx`; kurulum sihirbazının Şablonlar adımında da görünür). Saf mantık `src/lib/ai/tone.ts`, ayar anahtarı `text_tone`.
- Seçenekler: Dengeli (varsayılan, önceki davranış), Resmî, Samimi, Kısa ve net. Özel gün ve ürün metni istemlerine "Üslup:" satırı eklenir; Kısa ve net'te uzunluk 1-2 cümle. Anma ve dini günlerde ağırbaşlılık ve emojisizlik korunur. Sözlük metinleri sabittir, tondan etkilenmez.

## Dönemsel kampanyalar
- Liste `src/config/donemselKampanyalar.json` (26 kampanya; Aralık 2026 eklenenler: kar ve don konut, birikim BES, bahar evcil, bahar kasko, doğa sezonu ferdi kaza, taşınma nakliyat, yaz sağlık TSS, yaz İMM, hasat tarım, okul yolu koltuk, aile güvencesi hayat, sonbahar sağlık ÖSS, kış tesisat konut, yıl sonu işyeri, kış yolculuğu trafik). Saf mantık `src/lib/campaigns.ts`.
- Her kampanya bir ürün + konuya ve sabit bir güne bağlıdır (sabit tarihli özel günlerle çakışmaz; testle denetlenir). `productOccurrences` kampanya günlerini `product_slots` tablosuna `origin = 'donem'` ile ekler; Havuz'dan "Kaldır" ile atlanabilir.
- İçerik ürün akışından geçer (bilgi tabanı + kaynak kontrolü). Başlık kampanyadan gelir (`Occurrence.campaign`), metin istemine "Dönem:" satırı eklenir (yalnızca giriş için, yeni bilgi eklenmez).
- **Kampanya ekranı** (`kampanya/[id]`, Ürünler'deki kampanya satırına dokununca): içerik (ürün + konu), yapay zekâya verilen dönem bilgisi, açma/kapama, ürünün görsel istemleri ve ürün bilgileri bağlantıları, `ProduceCard`. `planCampaign`: sıradaki kampanya tarihine `product_slots` (`origin='donem'`, atlanmışsa yeniden açar) ekler; tarih uzak olsa da erken üretim `loadPoolOccurrences` ile Havuz'a düşer.
- Ürünler ekranında "Dönemsel kampanyalar" bölümünden tek tek açılıp kapatılır (`campaigns_off`); kapatılınca görseli olmayan gelecekteki yerleri silinir. Ürünü paylaşım dışı olan kampanya eklenmez.

## Logodan marka renkleri
- Ayarlar → Kurumsal kimlik'te logo varsa "Renkleri logodan al" kartı (`src/features/profile/BrandSection.tsx`, `logoColors.ts`). Logo telefonda 64 piksele küçültülüp PNG olarak okunur; internet ve yapay zekâ gerekmez.
- `src/lib/png.ts`: küçük PNG çözücü (fflate ile; 8 bit, taramasız). `src/lib/brandColors.ts`: beyaz/gri/saydam pikseller atılır, renkler gruplanır, en baskın ana renk olur (beyaz yazı okunacak kadar koyulaştırılır, kontrast ≥ 3), ikincisi vurgu rengi. Renk yoksa koyu gri önerilir. Öneriler kaydedilmeden önce kullanıcı değiştirebilir; renk dairesine dokununca vurgu, basılı tutunca ana renk olur.
- Yeni bağımlılık: `fflate` (saf JS, Expo Go'da çalışır).

## Haftalık özet bildirimi
- Her pazartesi 09.00'da tek bir yerel bildirim (`haftalik-ozet`): o hafta Hazır'da planlı paylaşım sayısı, onay bekleyen içerik sayısı ve ilk paylaşımın adı. Onay bekleyen varsa dokununca Toplu hazırla, yoksa Aylık takvim açılır.
- Saf mantık `src/lib/weekly.ts`, servis `src/features/notifications/weeklySummary.ts`. Sunucu olmadığı için bildirim içeriği kurulurken hesaplanır: uygulama her açıldığında (NotificationBridge) ve her onayda yeniden kurulur.
- Ayarlar → Paylaşım → "Haftalık özet" anahtarı (varsayılan açık, `weekly_summary`).

## Paylaşım performansı
- Ekran `src/app/performans.tsx` (Ayarlar → Paylaşım → Performans). Servis `src/features/social/statsService.ts`, saf mantık `src/lib/social/stats.ts`.
- Veri tabanı v22: `posts.template`, `posts.category` (onayda kaydedilir; kampanyalar 'kampanya') ve `post_stats` tablosu.
- Uygulamadan yayınlanan son 90 günün gönderileri için Graph API'den Facebook tepki/yorum/paylaşım ve Instagram beğeni/yorum okunur (mevcut izinler yeterli). Erişim sayıları `read_insights` ve `instagram_manage_insights` izinleriyle gelir (META_PERMISSIONS'a eklendi; yoksa sessizce atlanır ve ekranda not gösterilir). Ekran açılınca bayat sayılar yenilenir (ilk 7 gün 6 saatte, sonra 3 günde bir).
- Etkileşim puanı: beğeni + 2×yorum + 3×paylaşım. Özet: en iyi 5 paylaşım, şablonlara ve içerik türüne göre ortalamalar, son iki ay.
- "Başarılı şablonları daha sık kullan" (varsayılan açık, `template_smart`): en az 6 ölçülmüş paylaşım varsa şablon başına ağırlık (0,5–2; en az 2 ölçüm) `template_weights` ayarına yazılır, `loadTemplatePrefs` bunu `prefs.weights` olarak ekler; çeşitlilik açıkken `defaultTemplateFor` ağırlıklı ama tohuma bağlı seçer. Ağırlıklar tercihlerle birlikte kaydedilmez.

## İlk kullanım
- Takvim'in üstünde "Başlangıç" kartı (`src/features/onboarding/StartCard.tsx`, saf mantık `src/lib/onboarding.ts`): acente bilgileri ve logo, Gemini anahtarı, görselleri hazırla, ilk onay, Facebook/Instagram bağlantısı, ilk yedek. Adımlar gerçek durumdan hesaplanır; hepsi bitince ya da kapatılınca (`onboarding_dismissed`) görünmez.
- "Örnek paylaşımlar" ekranı (`src/app/ornekler.tsx`): yaklaşan günlerden en fazla 4 farklı tür (özel gün, ürün, sözlük, kampanya) acentenin renk, logo ve iletişim bilgileriyle çizilir; yapay zekâ gerekmez. Görsel varsa Havuz'dan ya da albümden gelir; yoksa görselsiz de dolu görünen şablonlar kullanılır (özel gün: Tebrik/Filtre, bilgi: Liste/Biliyor muydunuz). Sözlük ve ürün metinleri bilgi tabanından hazırlanır.

## Ana ekran widget'ı (yapılmadı)
- iOS widget'ı ve ana ekran kısayolları yerel (native) kod ister; uygulama Expo Go ile çalıştığı için şu an eklenemez. Geliştirme derlemesine (development build / TestFlight) geçilirse eklenebilir. Bu arada haftalık özet bildirimi ve paylaşım bildirimleri aynı işi görür.

## Anasayfa panosu ve üç bölümlü Havuz (v23)
- Alt menü: Anasayfa · Havuz · Stüdyo · Ayarlar. Hazır sekmesi kaldırıldı; içerik detayı (`hazir/[id]`) ve bildirim bağlantıları aynı kaldı.
- Anasayfa (`(tabs)/index.tsx`): Başlangıç kartı, Görselleri hazırla, Toplu hazırla ve açılıp kapanan üç panel. Panel durumları `app_settings` → `home_panels` (varsayılan: durum ve performans açık, harcama kapalı); mantık `src/lib/dashboard.ts`.
  - İçerik durumu: sıradaki paylaşım (zamanı geldiyse uyarı rengi) ve Paylaşılan / Hazır / Seçim bekleyen / Çalışılacak kutucukları; kutucuk Havuz'da ilgili bölümü açar (`/havuz?bolum=secim|onayli|hazirlanacak`).
  - Paylaşım performansı: ölçülen paylaşım, ortalama etkileşim, erişim, en iyi 3 paylaşım, en iyi içerik türü ve şablon; "Tüm analiz" Performans ekranını açar. Sayılar Performans ekranında yenilenir (Anasayfa ağ isteği yapmaz).
  - Yapay zekâ kullanımı: bu ay / tüm zamanlar; model başına başarılı ve başarısız istek, ücretlide tahmini tutar (TL ve $), ücretsizde "Ücretsiz", kendi adresli hizmette "Fiyat bilinmiyor".
- Harcama kaydı: `ai_spend` tablosu (v23; sağlayıcı, model, ay, tür: metin/görsel/görsel denetimi; ok, failed, cost USD). `aiService.runWithBookkeeping` ve `vision.checkRelevance` her istekte yazar; ağ hatası ve anahtarsız denemeler sayılmaz. Maliyet = ücretli görsel hizmetinde görsel başına liste fiyatı (`src/lib/ai/spend.ts`). Kayıt bu sürümden itibaren tutulur.
- Havuz (`(tabs)/havuz.tsx`; satırlar `features/pool/PoolRow.tsx`, Onaylanan gibi küçük görselli): üstte Galeri'deki gibi seçim kontrolü (sayılarıyla): Seçim bekliyor · Onaylanan · Hazırlanacak (`src/lib/pool/sections.ts`). Yatay kayan gün şeridi kaldırıldı; günler liste olarak görünür. Onaylanan bölümü eski Hazır ekranıdır (`features/ready/ReadyList.tsx`). Hazırlanacak bölümünde üretim kartı, Tüm günler ve Özel gün ekle.
- Gün ekranı (`havuz/[key].tsx`): alternatifler, şablon, metin, paylaşım zamanı, onay; ayrıca Gün/Ürün bilgilerini düzenle, Günü kapat. Onaydan sonra "Sıradaki: …" ile bir sonraki seçim bekleyen güne geçilir.
- Havuz sekmesinin simgesinde seçim bekleyen içerik sayısı rozet olarak görünür.
- Seçim bekliyor listesinde bir günü sola kaydırınca "İlk görselle onayla" (seçili görsel varsa "Seçili görselle onayla") düğmesi açılır; Toplu hazırla ile aynı kod (`bulkApprove`) çalışır: metni yoksa yazılır, yasaklı ifade/kaynak sorunu olan günlerde kaydırma kapalıdır. VoiceOver'da aynı işlem eylemler menüsündedir. Kaydırma `components/SwipeRow.tsx` (PanResponder; ek kütüphane yok). İpucu bir kez gösterilir (`swipe_hint_seen`).
- Anasayfa "Bu hafta" paneli: önümüzdeki 7 günün içerikleri küçük görsellerle ve durumlarıyla (`weekStrip`).
- Aylık harcama sınırı (Yapay zekâ kullanımı paneli): `app_settings` → `spend_limit_try` (TL). Bu ayki tahmini tutar sınıra ulaşınca `buildCandidates` ücretli modelleri atlar (ücretsizlerle devam). Kur alınamazsa ve bu ay ücretli harcama varsa güvenli tarafta kalınıp ücretli modeller durdurulur. Elle tek model denemesi (`only`) sınırdan etkilenmez.
- Performans sayıları haftada bir kendiliğinden yenilenir (`StatsAutoRefresh`): Expo Go arka planda çalışamadığı için uygulama açıldığında ya da öne geldiğinde son yenilemeden 7 gün geçtiyse sessizce yapılır (`stats_auto_at`).

## Yedek biçimi 2 (ZIP)
- Büyük yedeklerde (yüzlerce görsel) tek JSON'a base64 yazmak iPhone'da "String length exceeds limit" hatası veriyordu. Yedek artık `agently-yedek-YYYY-MM-DD.zip`: `agently-yedek.json` (veri tabanı, sıkıştırılmış) + `media/<ad>` (görseller, sıkıştırmasız). Mantık `src/lib/backupZip.ts`.
- Yazma: görseller dosya dosya `File.bytes()` ile okunup `FileHandle.writeBytes` ile eklenir; her kaydın boyutu ve CRC'si başlıkta yazılır (veri tanımlayıcı kullanılmaz; böylece görselin içinde ZIP imzası geçse de okuma bozulmaz). Standart ZIP araçları da açar. 4 GB sınırı var.
- Okuma: fflate `Unzip` ile 1 MB'lık parçalar; seçim aşamasında görseller atlanır, geri yüklemede tek tek yazılır. Eski `.json` yedekler (biçim 1) de açılır.
- Ekranda ilerleme gösterilir ("Görseller ekleniyor · 120/274"). Önbellekteki eski yedek dosyaları yeni yedekten önce silinir.

## Paylaşım tarihi (v24)
- Gün ekranında (`havuz/[key].tsx`) tarih seçici artık her içerikte var. Ürün içeriğinde içerik takvimde yeni güne taşınır (eskisi gibi). Özel gün ve Sigorta Sözlüğü'nde gün takvimde yerinde kalır; yalnızca hatırlatmanın geleceği gün `pool_days.share_date`'e yazılır (boşsa günün ilk günü). Onay (`approve`, toplu hazırlama dâhil) bu günü kullanır. Seçilebilen aralık: bugün – 30 gün (özel gün daha ileriyse onun son günü). Takvimdeki günden farklıysa altında "Takvimdeki günden N gün önce/sonra paylaşılır." yazar.

## Sadeleştirme: tek yer, tek terim, İçerik sekmesi, Görsel istemleri
- **Terimler** her yerde aynı akış: Hazırlanıyor → Seçim bekliyor → Onaylandı → Paylaşıldı. Havuz bölümleri bu sırayla: Hazırlanıyor · Seçim bekliyor · Onaylandı (`src/lib/pool/sections.ts`; rota parametreleri `hazirlanacak|secim|onayli` aynı kaldı). Anasayfa kutucukları ve hafta şeridi de bu adları kullanır; toplu hazırlamada uygun gün "Onaylanabilir".
- **Her şey tek yerde:**
  - Anasayfa: başlangıç listesi, hafta, içerik durumu, performans, harcama; sağ üstte yalnızca Aylık takvim. Görsel üretim kartı ve Toplu hazırla yalnızca Havuz'da.
  - Havuz: takvim simgesi, "Tüm günler" ve "Özel gün ekle" bağlantıları kaldırıldı.
  - Önemli günler ve Özel gün ekle: İçerik > Önemli günler (ekranın üstünde "Özel gün ekle").
  - Sözlük seri ayarları: Sigorta Sözlüğü ekranındaki "Seri ayarları" düğmesi (`/ayarlar/sozluk`).
- **İçerik sekmesi** (`(tabs)/studyo.tsx`): Konular (Sigorta ürünleri, Önemli günler, Sigorta Sözlüğü, Gündem) · Görsel ve video (Görsel istemleri, Şablonlar, Galeri, Video hazırla) · Metin (Metin tonu, Hashtagler). Şablon, hashtag ve metin tonu formları `/ayarlar/[section]` ile açılmaya devam eder.
- **Ayarlar** gruplandı: Acentem (acente bilgileri, kurumsal kimlik, albümler) · Hesaplar (Yapay zekâ modelleri, Sosyal medya hesapları) · Bildirimler (Haftalık özet) · Veri (Yedekleme, Kaynak güncelleme). Performans Anasayfa panelinden açılır.
- **Görsel istemleri** (`src/app/istemler/index.tsx`, `istemler/[id].tsx`, mantık `src/lib/productPrompts.ts`): her sigorta ürünü için görsellerin çizildiği sahneler üç grupta: Genel sahneler (Nedir / Kimler için / Bilmeniz gerekenler), Teminat sahneleri (Neleri kapsar; teminat adı + sahne) ve Hasar anı sahneleri. Grup başına en fazla 12; ekle, sil, değiştir, Kaydet. Kayıt ürünü kullanıcı ürünü olarak saklar (`saveUserProduct`), ürün bilgileri değişmez; "Hazır istemlere dön" yalnızca görsel alanını uygulamanın hazır hâline döndürür. İlk genel sahne ürünün ana sahnesidir ve en az bir genel sahne zorunludur. Özel gün sahneleri gün düzenleme ekranında, sözlük görseli terim düzenlemede kalır.
- **Gün ekranı** (`havuz/[key].tsx`):
  - Sıra: başlık (Görselleri yenile, ⋯) → görseller → şablonlar → metin → kaynak kontrolü (yalnızca sorun varsa) → paylaşım zamanı → Görseli sil / Bunu seç ve onayla.
  - ⋯ menüsü (`showActionMenu`, `src/components/actionMenu.ts`; iOS'ta yerel eylem sayfası): Kendi görselini ya da videonu ekle · Gün/Ürün bilgilerini düzenle · Günü kapat / İçeriği takvimden kaldır.
  - Şablon çipleri: en fazla 5 tane öne çıkar (`src/lib/templates/quick.ts`): şu anki şablon, son 60 onaylanan içerikte en çok kullanılanlar, içerik türünün varsayılanı, performans ağırlığı, ayar sırası. Geri kalanlar "Diğer şablonlar · N" ile açılır.
  - "Metni yenile": Yeniden yaz · Daha kısa · Daha samimi · Daha resmî. Seçilen ton yalnızca o metin için kullanılır (`regenerateText(db, o, tone)`), Metin tonu ayarı değişmez. Sözlük metni sabit olduğu için menü açılmaz.

## Ayarlar ile İçerik ayrıldı, Şubeler kaldırıldı, Sosyal medya hesapları
- Bölümlerin (`src/features/profile/sections.tsx`) `place` alanı var: Şablonlar, Hashtagler, Metin tonu ve Sözlük serisi `icerik` → yalnızca `/icerik/[section]` ile açılır; `/ayarlar/[section]` yalnızca Ayarlar bölümlerini açar. Kayıtlar (ayarlar tablosundaki anahtarlar) aynı olduğu için veri taşımaya gerek olmadı; sihirbaz adımları aynı.
- **Şubeler** bölümü kaldırıldı (sihirbazda da yok). `branches` tablosu ve yedekteki şubeler silinmedi ama artık hiçbir yerde kullanılmıyor: yerel hashtag önerisi ve şehir günleri yalnızca acente adresine bakar.
- **Sosyal medya** bölümü kaldırıldı; kayıtlı hesap adresleri aynı `social_accounts` tablosunda kalır ve platform ekranlarında görünür. YouTube ve "diğer" olarak eklenmiş hesaplar silinmez, Sosyal medya hesapları ekranının altında listelenir.
- **Sosyal medya hesapları** (`src/app/sosyal/index.tsx`, eski Otomatik paylaşım ekranının yerine): Instagram, Facebook, X, TikTok, LinkedIn satırları; her biri `sosyal/[platform].tsx` ekranında hesap adresi (kullanıcı adları tek biçime getirilir, `src/lib/social/platforms.ts`) + bağlantı + adım adım kurulum:
  - Facebook / Instagram: tek Meta bağlantısı (`features/social/MetaConnect.tsx`, eski ekran); Facebook ekranında Facebook anahtarı, Instagram ekranında Instagram ve hikâye anahtarları.
  - X: paylaşım API'si Şubat 2026'dan beri ücretli (istek başına), bu yüzden anahtar yok; tıklayarak paylaşım (aşağıya bakın).
  - LinkedIn: geliştirici uygulaması + Token Generator'dan openid, profile, w_member_social izinli anahtar (60 gün). `GET api.linkedin.com/v2/userinfo` ile doğrulanır; kalan gün gösterilir, 7 günden az kalınca Token Generator düğmesi çıkar.
  - TikTok: otomatik paylaşım denetimli geliştirici uygulaması ve sunucu istediği için anahtar yok; işletme hesabı ve TikTok uygulamasıyla paylaşım adımları anlatılır.
  - LinkedIn anahtarı Keychain'de (`linkedin_token`); bağlantı (ad, üye kimliği `sub`, tarih, tek dokunuş açık/kapalı) ayarlarda `social_linkedin`. Servis: `features/social/accountsService.ts`.

## Paylaşım yöntemleri: ücretsiz otomatik varsa otomatik, yoksa tıklayarak
- Facebook: Sayfada planlı, kendiliğinden (değişmedi). Instagram: bildirimden tek dokunuşla API ile (değişmedi).
- **LinkedIn: tek dokunuşla yayın** (ücretsiz "Share on LinkedIn", `w_member_social`). LinkedIn planlı paylaşım sunmadığı için Instagram gibi: paylaşım saatinde bildirim, dokununca `features/social/linkedinService.ts` görseli yükler (`/rest/images?action=initializeUpload` + PUT) ve `/rest/posts` ile kişisel profilde yayınlar (çok sayfalıda multiImage, en fazla 20). Videolar elle. Metin LinkedIn "little text" biçimine çevrilir (ayrılmış karakterler kaçırılır, #etiketler hashtag olur; `src/lib/social/linkedin.ts`). `LinkedIn-Version` başlığı bir önceki ay (kabul edilmezse en fazla 4 ay geriye) olarak hesaplanır. Gönderi durumu `posts.li_status / li_error / li_url` (v25). LinkedIn ekranında "LinkedIn'de tek dokunuşla yayınla" anahtarı; içerik ekranında LinkedIn satırı, "LinkedIn'de şimdi yayınla".
- **Bildirim** (`src/lib/social/reminder.ts`): tek dokunuş platformlarına göre başlık ("Instagram'da / LinkedIn'de / Instagram ve LinkedIn'de yayınla") ve bağlantı `/hazir/<id>?publish=ig,li`; içerik ekranı sırayla Instagram, sonra LinkedIn'de yayınlar.
- **X ve TikTok: tıklayarak.** Hesap adresi yazılınca içerik ekranında "X'te paylaş" / "TikTok'ta paylaş" düğmeleri: kısa açıklama, sonra metin panoya kopyalanır ve iOS paylaşım sayfası görselle açılır.

## Fotoğraf albümleri Ayarlar'dan çıktı
- **Aralık 2026: tamamen kaldırıldı** (Erdem'in isteği). İçerik menüsündeki satır, `albumler` bölümü, `AlbumsSection`/`AlbumDetail` ve `/album/[id]` ekranı silindi; Havuz motoru artık albümden fotoğraf seçmez (`addAlbumPhoto` silindi). Veri kaybı olmasın diye `albums`/`album_photos` tabloları, depo fonksiyonları ve yedekleme desteği duruyor; daha önce Havuz'a eklenmiş albüm fotoğrafları (`source: 'album'`) yerinde kalır. Aşağıdaki eski notlar tarihçedir.
- Ayarlar'dan ve kurulum sihirbazından kaldırıldı (`wizard: false`, sihirbaz `WIZARD_SECTIONS` kullanır). Özellik ve fotoğraflar silinmedi: Atatürk ve milli günlerde (özel günlerde `album: "ataturk"`) ilk alternatif bu albümden geldiği için İçerik > Görsel ve video > Fotoğraf albümleri (`/icerik/albumler`) altına taşındı.

## Birden fazla Instagram hesabı
- iOS'ta Instagram'ın paylaşım ekranı her zaman Instagram uygulamasında o an açık olan hesabı getirir; başka uygulamalar hesabı seçemez (resmî yol yok).
- Elle paylaşımda: içerik ekranındaki Paylaş, ayarlarda Instagram kullanıcı adı varsa önce "Instagram'da @hesap seçili olsun" uyarısını gösterir (üstte "… olarak paylaşılıyor" yazısını kontrol, gerekirse sağ üstteki dişliden hesap değiştirme). "Bir daha gösterme" → ayar `ig_account_hint_off`.
- Kesin çözüm Meta bağlantısıdır: tek dokunuşla yayın API ile doğrudan bağlanan işletme hesabına gider. Meta bağlanınca Instagram kullanıcı adı boşsa bağlanan hesapla doldurulur. Instagram ekranında bu durum anlatılır.

## Meta kurulum adımları düzeltildi
- "Meta for Developers'ı aç" düğmesi `developers.facebook.com/apps/` yerine ana sayfayı açar: giriş yapılmamışken `/apps/` Meta'da "link broken" hatası veriyordu.
- Adımlar 7'ye çıktı: Instagram işletme hesabı → geliştirici hesabı (giriş, kayıt, telefon doğrulama) → uygulama oluşturma ("Manage everything on your Page" + "Manage messaging & content on Instagram") → izinleri Use cases > Customize'da ekleme → Graph API Gezgini → uzun süreli anahtar → yapıştır. Telefonda Safari'de açma notu ve "Adresi kopyala" düğmesi var.

## Kolay Meta kurulumu (sihirbaz) ve Meta başvuru paketi
- Facebook/Instagram ekranında artık önce **Kolay kurulum** var (`src/app/sosyal/meta-kurulum.tsx`); eski 7 adımlı elle kurulum "Elle kurulum (gelişmiş)" altında kapalı duruyor.
- Sihirbaz 6 adım, her adım ayrı ekran, ilerleme çubuğu ve açılıp kapanan "Ne yapmalıyım?" kartı: Hazırlık → Facebook ile giriş → Uygulama oluştur → İzinleri ekle → Gizli kod → Bağlan. Sayfalar uygulama içi tarayıcıda açılır (`react-native-webview` 14.0.1, `features/social/MetaWebView.tsx`; web önizlemesinde `.web.tsx` yer tutucu). Çerezler adımlar arasında korunur, acente bir kez giriş yapar.
- Otomatik yapılanlar (`src/lib/social/metaSetup.ts`, testli): uygulama kimliği panel adresinden (`/apps/{id}/`) bulunur ve `meta_app_id` ayarına yazılır (gizli değil; yarıda kalırsa devam için), izin/ayar sayfaları doğrudan o uygulamaya açılır; gizli kod "Panodan al" ile panodan ayıklanır (yalnızca bellekte, saklanmaz); Bağlan adımında Facebook izin penceresi (`dialog/oauth`, `response_type=token`, dönüş `facebook.com/connect/login_success.html`) açılır, dönüşteki anahtar adresten yakalanır, `exchangeToken()` ile uzun süreliye çevrilir, `fetchPages` + `connectPage`; birden çok Sayfa varsa seçim gösterilir.
- Yedek yol: "Olmuyor mu? Gezgin ile anahtar al" Graph API Gezgini'ni aynı tarayıcıda açar; kopyalanan anahtar panodan alınır ve yine otomatik uzun süreliye çevrilir (Hata Ayıklayıcı adımı gerekmez).
- Gerçek cihazda doğrulanmadı (bu ortamdan facebook.com erişilemiyor): Facebook'un uygulama içi tarayıcıda izin penceresini kabul etmesi ve login_success dönüşü. Engellenirse Gezgin yolu çalışır.
- **Meta başvuru paketi** (`docs/`): `META_BASVURU.md` (hazırlık listesi, uygulama ayarları, izin gerekçeleri İngilizce, veri soruları, inceleme notları, ekran kaydı senaryosu, sık ret nedenleri, TestFlight + `react-native-fbsdk-next` planı), `gizlilik-politikasi.html` ve `veri-silme.html` (TR+EN; `[İLETİŞİM E-POSTASI]` doldurulacak, GitHub Pages / Netlify ile yayınlanabilir). Onaydan sonra tek "Facebook ile bağlan" düğmesi App ID ve client token ile bağlanacak.

## Reklamlar (tanıtım afişleri)
- İçerik sekmesinde yeni **Reklam** grubu: **Reklamlar** (`src/app/reklamlar/index.tsx`) ve **Reklam görsel istemleri** (`src/app/reklamlar/istemler.tsx`). Düzenleyici: `src/app/reklamlar/[id].tsx`.
- Düzen örnek afişteki gibidir (`features/ads/AdCanvas.tsx`, 1080×1350): logo (yoksa acente adı) → üst yazı (iki yanında çizgi) → büyük italik ana başlık + kıvrımlı vurgu çizgisi → 1–3 ürün kartı (simge, başlık, açıklama, altta görsel; görsel yoksa büyük soluk simge) → en fazla 4 öne çıkan (simge + kısa yazı) → çağrı düğmesi (takvim simgesi, başlık, alt yazı) → isteğe bağlı telefon · web. Renkler acentenin ana renginden türetilir. Yazı boyutları tahmini genişlikle sığdırılır (`fitSize`, `fitTitle`: kart başlığı kelime bölmeden 2, gerekirse 3 satır).
- Görseller: arka plan ve her kart için ayrı görsel, yapay zekâ zinciriyle (`generateAdImage`). Görsellerde yazı istenmez; tüm Türkçe yazıları uygulama basar (modellerin bozuk Türkçe yazı sorunu yok, yasaklı ifade denetlenebilir). Her görsel için Oluştur/Yenile, Galeriden, Kaldır; "Görselleri oluştur" hepsini sırayla çizer. Değişen/kaldırılan görsel başka reklam kullanmıyorsa silinir.
- **İstemler Türkçe görünür, İngilizce gönderilir** (`src/lib/ads/scenes.ts`, `src/lib/ads/ads.ts`): 23 ürünün kart sahnesi ve 6 arka plan seçeneği Türkçe + özenle yazılmış İngilizce çifttir. Kullanıcı Türkçeyi değiştirirse metin modeliyle bir kez İngilizceye çevrilir (`buildSceneTranslationRequest`, yer adları/ayrıntılar korunur) ve `ad_scene_en` ayarında saklanır; metin hizmeti yoksa Türkçesi gönderilir. Son isteme kalite, ışık, kompozisyon, "hiç yazı/logo olmasın" ve oran (arka plan 4:5, kart 3:4) eklenir (`adImagePrompt`).
- Reklam görsel istemleri ekranı: ürün kartı istemleri (düzenle / hazır isteme dön; yeni reklamlarda ve "Ürünü değiştir"de kullanılır) ve arka plan seçenekleri (ad + Türkçe istem, en çok 10; ekle/sil/hazır listeye dön). Ayar: `ad_prompts`.
- Denetim (`adProblems`): ana başlık ve en az bir kart zorunlu, karakter sınırları, görseldeki tüm yazılarda yasaklı ifadeler ("garanti", "en ucuz"…); sorun varsa "Paylaşıma ekle" kapalı.
- Paylaşıma ekle: görsel ExportProvider'da (`kind: 'ad'`, tüm görseller yüklenince) 1080×1350 kaydedilir, paylaşım metni yapay zekâyla (yasaklı ifade çıkarsa yeniden; olmazsa görseldeki yazılardan) ve hashtagler ürünlerden üretilir, seçilen saatle "Paylaşıma hazır"a eklenir (`dayId` `reklam:<id>`, kategori `reklam`; Facebook planı ve bildirim olağan şekilde). Silinen reklam paylaşımı Havuz'a gün açmaz.
- Veri: v26 `ads` tablosu (tasarım JSON). Müşteri verisi yok. Yedeğe kendiliğinden girer.
- Doğrulama: web'de liste, düzenleyici, yasaklı ifade uyarısı, istem düzenleme ve tuval (örnek görsellerle) denendi; gerçek görsel üretimi ve iPhone'da dışa aktarma bu ortamda denenemedi.

## Reklam şablonları
- Reklam düzenleyicide önizlemenin altında **Şablon** seçici: her şablon reklamın kendi yazı ve görselleriyle küçük canlı önizleme olarak gösterilir. Tasarımda `layout` alanı (eski kayıtlar Vitrin açılır).
  - **Vitrin**: manzara üstünde görselli ürün kartları (örnek afiş düzeni).
  - **Manşet**: tam sayfa fotoğraf, beyaz zeminli logo, altta büyük iki satırlı başlık, ürün etiketleri (simge + ad), öne çıkanlar onay işaretli satırlar, beyaz çağrı düğmesi. Kart görselleri kullanılmaz.
  - **Liste**: üstte fotoğraf, yuvarlak köşeli beyaz panelde başlık ve ürün satırları (kart görseli yuvarlak küçük resim, yoksa simge), altta tam genişlikte çağrı şeridi (iletişim şeridin içinde). Öne çıkanlar gösterilmez.
  - **Premium koyu**: koyu zemin (arka plan görseli %30 saydam), altın vurgu (acentenin ikinci rengi farklıysa o), yuvarlak altın çerçeveli kart görselleri, altın çağrı düğmesi.
  - **Sade**: krem zemin, sola yaslı büyük başlık, yuvarlak köşeli fotoğraf bloğu, simgeli beyaz ürün kutuları, koyu çağrı düğmesi. Kart görselleri ve öne çıkanlar kullanılmaz.
- Şablonun kullanmadığı kısımlar düzenleyicide gizlenir (kart görseli satırları, Öne çıkanlar bölümü); "Görselleri oluştur" yalnızca kullanılan görselleri çizer; dışa aktarma yalnızca çizilen görsellerin yüklenmesini bekler (`adImageCount`).
- Düzeltme: reklam renkleri `shade` ile yanlış yönde (açılarak) hesaplanıyordu; artık koyulaştırılıyor (Vitrin kartları örnekteki gibi lacivert).

## Reklamlarda hikâye (9:16)
- Reklam düzenleyicide önizlemenin üstünde **Gönderi 4:5 / Hikâye 9:16** geçişi. Beş şablonun hepsinin hikâye düzeni var (`AdCanvas` `format="story"`, 1080×1920): üstte 200, altta 200 px Instagram'ın profil ve yanıt alanları için boş bırakılır, kalan ek yükseklik şablonun esneyen kısmına verilir (Vitrin/Premium koyu kart yüksekliği, Liste ve Sade fotoğraf alanı, Manşet arka plan geçişi).
- "Paylaşıma hazırla" bölümünde **Hikâye (9:16) sürümünü de hazırla** anahtarı (varsayılan açık, tasarımda `withStory`). Açıksa paylaşıma eklerken hikâye görseli de dışa aktarılır ve gönderinin `storyFile` alanına yazılır: Paylaşıma hazır ekranında hikâyede paylaşılabilir, Instagram hikâye ayarı açıksa tek dokunuşla yayında hikâye de gider. Hikâye üretilemezse gönderi yine eklenir.

## Reklam metinleri yapay zekâyla
- Reklam düzenleyicide **Metinler** bölümü: "Reklamın konusu (isteğe bağlı)" (ör. yaz dönemi kasko; tasarımda `brief`) ve **Metinleri yapay zekâ ile yaz**. Üst yazı, ana başlık, kart açıklamaları, öne çıkanlar ve çağrı (başlık + alt yazı) tek istekte yazılır (`buildAdCopyRequest`); kart başlıkları (ürün adları), görseller ve şablon değişmez. "Önceki metinlere dön" ile geri alınır.
- Kart açıklamaları ürünün kaynaklı bilgilerine (ürün `facts`) dayanır; metin tonu ayarı kullanılır. Yanıt `parseAdCopy` ile denetlenir: karakter sınırlarına kırpılır, yasaklı ifadeler ile "en uygun" ve "indirim" geçerse reddedilip en fazla üç kez yeniden istenir. Öne çıkanların simgeleri korunur.
- **Yeni reklam** açılınca metinler bir kez kendiliğinden yazılır; metin hizmeti yoksa sessizce hazır metinler kalır.

## Meta kurulumu: eksik izin denetimi
- Sorun (kullanıcı ekranı): Gezgin'den alınan anahtarda `pages_read_engagement` yoktu; Sayfalar listelendi ama Sayfa seçilince Graph #100 İngilizce hatası çıktı ve kurulum orada kaldı.
- Artık Kolay kurulumda anahtar uzun süreliye çevrilince `/me/permissions` okunur (`fetchPermissions`, `missingPermissions`). Facebook için zorunlu üç izinden (pages_show_list, pages_read_engagement, pages_manage_posts) biri ya da Instagram izinleri eksikse Sayfa seçiminden önce **eksik izin ekranı** açılır: eksikler Türkçe adlarıyla (pencerede kapatıldıysa belirtilir), "İzinleri yeniden ver" (izin penceresini `auth_type=rerequest` ile açar), "İzinler adımına dön", Gezgin'den gelindiyse "Gezginde eksik izinleri ekleyip yeniden dene"; yalnızca Instagram izinleri eksikse "Şimdilik Instagram olmadan devam et".
- Kolay kuruluma **Giriş ayarı** adımı eklendi (Gizli kod ile Bağlan arası, 7 adım): Facebook Login for Business > Settings sayfasını açar (`appLoginSettingsUrl`), Client/Web/Embedded browser OAuth login = Yes ve Valid OAuth Redirect URIs'e `https://www.facebook.com/connect/login_success.html` ("Adresi kopyala" düğmesi). Bağlan adımında Facebook'un "URL Yüklenemedi / Uygulama Domainleri" sayfası WebView'deki yazıdan tanınır (`isDomainErrorText`, `MetaWebView.onPageText`) ve "Giriş ayarını yap" kartı çıkar. Not: yeni Meta panelinde ayar sayfasının adresi/adı doğrulanamadı (Facebook buradan açılamıyor); sayfa açılmazsa kullanıcı soldaki menüden bulur.
- Uygulama oluştururken Meta'nın "Verify your session to continue" penceresi (işletme portföyü bağlanırken) WebView yazısından tanınır (`isVerifySessionText`; MetaWebView yazıyı 1,5 sn'de bir, değişince bildirir) ve "İşletme portföyü olmadan devam edin" kartı çıkar (Close → Previous → portföy bağlamadan → Create app). Oluşturma ekranı (`/apps/creation`) açıkken Uygulama adımında Devam kapalıdır; sonraki adımlarda bu ekran görülürse "Uygulama adımına dön" kartı çıkar (eski kayıtlı uygulama kimliğiyle yanlışlıkla ilerlemeyi önler). Kayıtlı kimlik varsa "Yeni uygulama oluştur" düğmesi var.
- Bağlan adımında Facebook'un "Sorry, something went wrong" sayfası tanınır (`isFacebookBrokenText`) ve "Gezgin ile devam et" kartı çıkar. Olası neden: "Manage everything on your Page" kullanım alanı Facebook Login for Business kullanıyor; bu üründe giriş penceresi `scope` yerine yapılandırma kimliği (`config_id`) bekliyor. config_id desteği eklenmedi (kullanıcıya ek bir yapılandırma adımı daha getirir); Gezgin yolu aynı uygulama ve gizli kodla çalışıyor.
- Gezgin'de Generate Access Token telefonda "Bu akışı mobilde desteklemiyoruz" diyor; bu yazı tanınır (`isMobileUnsupportedText`) ve "Bu adımı bilgisayarda yapın" kartı çıkar (bilgisayarda Gezgin → anahtarı Evrensel Pano/Notlar/AirDrop ile telefona → Panodan al). Gizli kod yalnızca hafızada olduğundan uygulama kapanırsa 5. adım yeniden yapılır.
- Graph izin hataları Türkçe anlatılır (`explainGraphError`: mesajdaki izin adları `PERMISSION_LABELS` ile). Sayfa listesinde hata olursa "İzinleri yeniden ver" görünür; "Girişi yeniden başlat" de kapatılan izinleri yeniden sorar.
- Gezgin açıklaması numaralı izin listesiyle yazıldı; Bağlan adımında Gezgin açıkken "İzin listesini kopyala" var. Elle kurulumda yapıştırılan anahtarın izinleri de denetlenir.

## Paylaş düğmesi: Facebook + Instagram'da otomatik yayın; yükleme düzeltmesi; yedek sıkıştırma
- **Hata düzeltmesi:** SDK 58'de global `fetch` Expo'nun fetch'idir (`expo/src/winter`); FormData'ya `{ uri, name, type }` nesnesi eklemeyi desteklemez ("Unsupported FormDataPart") ve istek telefonda düşüyordu → "Meta'ya bağlanılamadı". `metaService.upload` artık `{ name, type, bytes: () => File.bytes() }` ekler (Expo'nun FormData dönüştürücüsü `bytes()` olan nesneyi kabul eder). Dosya yoksa Türkçe hata verir. Bu hata tüm Facebook/Instagram yüklemelerini etkiliyordu.
- **Paylaş düğmesi:** Meta bağlıysa Paylaş, onay sorup Facebook Sayfasında (`publishFacebookNow`: planlı gönderi varsa önce kaldırır, sonra hemen yayınlar) ve Instagram'da (`publishInstagram`) aynı anda yayınlar. Sonuç düğmenin hemen altında "Paylaşım sonucu" kartında: Paylaşıldı / Hata verdi (+ mesaj, "Yeniden dene") / Paylaşılıyor; "Gönderiyi aç". Paylaşmadan önce hiçbir durum gösterilmez (eski "Otomatik paylaşım" kartından Facebook/Instagram satırları kaldırıldı; LinkedIn satırı duruyor). Daha önce yayınlanmışsa sonuç kalıcı görünür. Birinde başarı varsa içerik "Paylaşıldı" olur. Videolar Instagram'a otomatik gitmez (mesajla belirtilir). Paylaşım menüsü "Elle paylaş (paylaşım menüsü)" düğmesine taşındı. Bildirimden gelen tek dokunuş Instagram yayını da aynı sonuç kartını kullanır.
- **Yedek sıkıştırma:** ZIP'e yazılırken görseller JPEG'e küçültülür (en uzun kenar 2048 px, kalite %75, `backupBytes`); küçültülen daha büyükse özgünü yazılır. Logo (`logo-*`, saydamlık) ve videolar olduğu gibi kalır. Telefondaki dosyalara dokunulmaz. Not: .png adlı dosya yedekte JPEG içerikle saklanır; geri yüklenince görüntüleme içerikten çözdüğü için sorun olmaz.

## Geçmiş paylaşımlar ve "Genel" şablonu
- **Geçmiş paylaşımlar** (İçerik > Geçmiş > Geçmiş paylaşımlar; `src/app/gecmis/`): bağlı Facebook Sayfasının `/{page}/posts` ve Instagram işletme hesabının `/{ig}/media` gönderileri sayfa anahtarıyla alınır (`historyService.syncPastPosts`). Görseller (karuselde en fazla 10, videoda kapak) telefona indirilir (`gecmis-*`; Meta'nın görsel adresleri süreli), metin `splitCaption` ile ana metin + hashtag listesine ayrılır. Tablo `past_posts` (v27). İlk alımda hesap başına en fazla 50 gönderi; "Yeni paylaşımları getir" bilinen gönderiye gelince durur; "Daha eski paylaşımları getir" kayıtlı imleçten 25'er devam eder (`history_after_*`, `history_end_*` ayarları). Ayrıntıda metni/hashtagleri kopyala, görselleri Fotoğraflar'a kaydet, gönderiyi aç, uygulamadan kaldır (Meta'daki gönderiye dokunmaz). Yorumlar ve kişi verisi ALINMAZ. Yedeğe girer (tablo + görseller). Tek görselli Facebook gönderisinde ek görseli ile `full_picture` aynı fotoğrafın farklı adresleridir; yalnızca ek görseli (yoksa `full_picture`) alınır. Eski sürümün çift indirdiği görseller `repairFacebookDuplicates` ile bir kez temizlenir (Geçmiş ekranı açılınca/eşitlemede; Facebook yeniden okunur, fazla dosyalar silinir; bayrak `history_fb_dedupe_v1`).
- **Geçmiş paylaşımlar ekranı düzeni**: aynı paylaşımın Facebook ve Instagram kayıtları tek kartta (`groupPastPosts`, testli: metin `captionKey` ile aynı, en az 12 karakter, en fazla 48 saat arayla; metinsiz ya da çok kısa metinli kayıtlar en fazla 10 dakika arayla paylaşılmışsa, platform başına bir kayıt; kartta görseli olan, ikisinde de varsa Instagram kaydı; altında iki platform rozeti). Öne çıkan bölüm "Önümüzdeki 30 gün · geçmiş yıllar": önceki yıllarda bugünden itibaren 30 gün içindeki bir güne denk gelen paylaşımlar (`isUpcomingPast`, `daysUntilAnniversary`; bu yılın son ~6 ayı sayılmaz), en yakın gün önce, aynı günde yeni yıl önce; kartta "Yarın / 12 gün sonra". Geri kalanı "Diğer paylaşımlar (N)" altında (yeniden eskiye, kapalı gelir). "Geçmişte bugün" de kapalı gelir. Filtre sayıları kart sayısıdır. Ayrıntı ekranı aynı gruptaki diğer kaydı da bulur: iki rozet, "Facebook'ta aç" / "Instagram'da aç", kaldırma iki kaydı birlikte kaldırır.
- **Geçmiş yılların otomatik taranması** (`scanUpcomingPast`): Geçmiş ekranı açılınca günde bir kez (`history_scan_day`), "Yeni paylaşımları getir"de her seferinde; son 5 yılın (`UPCOMING_YEARS`) aynı 30 günlük dönemi (`upcomingWindows`) Facebook `/{page}/posts` ve Instagram `/{ig}/media` uçlarına `since`/`until` ile sorulur, aralık dışı gönderi kaydedilmez. Taranan aralık yıl ve platform başına `history_scan_v1` ayarında tutulur; ertesi gün yalnızca yeni eklenen gün sorulur (`scanPlan`, testli). "Daha eski paylaşımları getir" imlecine dokunmaz.
- **Genel şablonu kaldırıldı (Aralık 2026)**: Kullanıcının kendi acentesine özel olduğu için `genel` ve `assets/templates/genel-bant.png` silindi. `TEMPLATE_PREFS_VERSION` 6; varsayılanlar gradyan / soru / gradyan. Genel'i kullanan eski içerikler varsayılan şablona döner; performans ekranında "Genel (kaldırıldı)" yazar.
- **Kendi şablonları** (Ayarlar > Şablonlar > "Kendi şablonunu ekle", `src/app/sablon-ekle.tsx`, `?id=` ile düzenle/sil): kullanıcı istediği kadar çerçeve/bant görseli ekler (PNG, JPG, HEIC). `convertToPng` (`src/features/templates/customTemplates.ts`) ImageManipulator ile en geniş kenarı 1600 px'e indirip PNG kaydeder (`sablon-*.png`, saydamlık korunur; yedekte sıkıştırılmaz). Liste ayar `custom_templates` (JSON) içinde: `{id: 'ozel-…', name, fileName, aspect, placement: tam|alt|ust, showHeadline, group: gonderi|bilgi}`; `setCustomTemplates` ile `allTemplates()`'e katılır (önce kullanıcınınkiler), `loadTemplatePrefs` önce yükler. Yer önerisi orana göre (≥1,8 alt bant). Çizim (`PostCanvas` özel dal): tam ekran fotoğraf + başlık (alt/tam'da üstte, üst bantta altta) + görsel (tam: tüm tuval; alt/üst: tam genişlik). Logo/telefon/web ayrıca çizilmez. Silinen şablonu kullanan içerik varsayılana döner ("Silinen şablon"). Web'de dosya sistemi olmadığından PNG kaydı yalnızca telefonda çalışır (web testinde taklit edildi).

## Geçmişte bugün, yeniden paylaşım, takvimde geçmiş paylaşımlar
- **Geçmişte bu hafta** (`OnThisDayCard`): önceki yıllarda bugünden itibaren 7 gün (`WEEK_DAYS`) içindeki günlerde paylaşılanlar (`upcomingPast`, testli), en yakın gün önce; FB+IG kayıtları tek kartta (`groupPastPosts`); kartta "Bugün/Yarın/3 gün sonra · N yıl önce", tarih ve platformlar. Anasayfada (Bu haftanın altında) ve Geçmiş paylaşımlar ekranında; ikisinde de kapalı gelir. Açılınca `scanUpcomingPast` (günde bir kez; aynı anda iki istek tek taramada birleşir) eksik geçmiş yıl paylaşımlarını getirir. Gösterilecek bir şey yoksa görünmez. (Eski `onThisDay` yalnızca testlerde kaldı.)
- **Yeniden paylaş / planla** (`src/app/gecmis/paylas.tsx`, ayrıntı ekranındaki düğme): tarih-saat seçici, metin ve hashtag düzenleme, "Metni yeniden yaz" (`rewritePastText` → `buildRepostTextRequest`; aynı kurallar, eski tarih/kampanya taşınmaz, yasaklı ifade içeren sonuç reddedilir; "Eski metne dön"). "Planla" → `repostPast`: görseller `yeniden-*` olarak kopyalanır (geçmiş kaydı etkilenmez), `posts`'a `dayId = gecmis:<id>`, `category = 'gecmis'` (performansta "Yeniden paylaşım") ile eklenir, bildirim ve Facebook planı kurulur. "Şimdi paylaş" → gönderi şimdiki saatle eklenir ve Hazır ekranı `paylas=1` ile açılır; Paylaş onayı (Facebook + Instagram) kendiliğinden gelir. Videolar yeniden paylaşılamaz (yalnızca kapak görseli var). `removePost` `gecmis:` gönderilerinde havuz durumuna dokunmaz.
- **Tüm hesaplarda yeniden paylaşım**: Görseller kopyalanırken `prepareForAllAccounts` ile JPEG'e çevrilir ve oranı Instagram aralığının (4:5–1,91:1) dışındaysa ortadan kırpılır (`instagramCrop`, testli). "Şimdi paylaş"ta bildirim/Facebook planı KURULMAZ (önceden Facebook arka planda tek başına gidiyordu); Hazır ekranındaki Paylaş onayı bağlı tüm hesaplarda (Facebook, Instagram, LinkedIn — LinkedIn bağlıysa) birlikte yayınlar. Planlanan yeniden paylaşımda Facebook kendi sunucu planlamasıyla yayınlar; Instagram ve LinkedIn'in sunucusu olmadığından `publishDueReposts` (NotificationBridge: açılışta ve uygulama öne gelince) saati gelmiş (son 48 saat) `gecmis` gönderilerini bu hesaplarda yayınlar; hata alan hesap yeniden denenmez, hata Hazır ekranındaki Paylaşım sonucu kartında görünür. Hazır ekranının Paylaş düğmesi artık LinkedIn'i de otomatik hedefe ekler (tüm içerikler için).
- **Paylaşım sonucu zamanı ve planlı Facebook doğrulaması** (v29: `posts.fb_at/ig_at/li_at`): Her hesap satırında yayınlanma tarihi ve saati gösterilir (eski kayıtlarda Facebook için planlanan saat, Instagram/LinkedIn için `sharedAt`). Hazır ekranı açılınca `confirmScheduledFacebook` saati geçmiş planlı Facebook gönderisini Graph API'den sorar (`is_published,created_time`): yayındaysa durum "published" ve `fb_at` = Facebook'un yayın zamanı olur; Facebook'ta silinmişse kayıt temizlenir (yeniden paylaşılabilir). `publishFacebookNow` saati geçmiş planlı gönderiyi artık önce doğrular; yayındaysa silip yeniden göndermez, doğrulanamazsa (bağlantı yok) çift paylaşım olmasın diye hata döner.
- **Takvim**: geçmiş paylaşımlar kendi günlerinde mor nokta (`colors.history`, tema dosyasında) + açıklama; seçili günde o günün geçmiş paylaşımları ve önceki yıllarda aynı gün paylaşılanlar ("1 yıl önce bugün") listelenir, dokununca ayrıntı açılır.

## Kişisel gündem (Aralık 2026)
- Kaynaklar: Google gündem RSS + Google Haberler RSS (`news.google.com/rss`, arama `rss/search?q=…&hl=tr&gl=TR&ceid=TR:tr`; ücretsiz, anahtarsız). Akışlar `newsFeeds(prefs)`: ülke geneli (manşetler), `"<şehir>" when:1d`, `şehit when:2d`, şehir + kar tatili/okullar tatil/eğitime ara, şehir + meteoroloji/kar/fırtına/sağanak/deprem/sel. Şehir/tür şartı başlıkta aranır (`needCity`, `needKind`), 2 günden eski haber atlanır, aynı olayın haberleri kelime benzerliğiyle teke iner (`dedupeStories`).
- Sınıflama (`classifyTrend`): yeni türler `sehit` (hassas sayılmaz) ve `tatil`. İlgi alanları `topicsOf` (ulke, sehir, sehit, tatil, hava, spor), önem `relevance` (şehirde tatil 100, şehit 90, şehirde afet 80, şehir 60…). Tonlar: `taziye` (başsağlığı; özel gün notu "şehitlerimizi anma/başsağlığı" içerdiğinden `customDayToDefinition` gün tonunu `solemn` yapar) ve `duyuru`.
- Ayar `trend_prefs` (`{city, topics}`, varsayılan Ankara + hepsi); ekranda filtre düğmeleri ve "Konularım" kartı. Tablo `trends` v28: `link`, `published_at` ("Haberi aç", "2 saat önce").
- GitHub görevi: `pickNewsAlerts` (şehirde tatil, şehit, şehirde afet; tür başına günde bir, anahtar `tür:gün`) + eski `pickNotable`; en fazla 4 bildirim. Tatil 06:00'dan bildirilir (`isQuietHour(now, 'tatil')`). Şehir/konular `vars.GUNDEM_SEHIR` / `vars.GUNDEM_KONULAR`.

## Video hazırla: konu kaynakları ve uygulamada video oluşturma (Aralık 2026)
- Konu kaynakları (`src/app/video.tsx`): Takvim (90 gün, arama), Sigorta ürünleri (ürün → konu; "güne ekle"de `planProductContent` ile o güne planlanır), Sözlük (terim; özel gün olarak eklenir), Gündem (bugün; `prepareFromTrend`), Geçmiş paylaşımlar (metin yeniden anlatılır; tarih/fiyat taşınmaz), Kendi konum. Senaryo geçici gün bilgisiyle (`Draft.occ`) yazılır; takvime kalıcı ekleme yalnızca video güne eklenince yapılır (`Draft.persist`), böylece yalnızca senaryo yazdırınca takvime boş gün eklenmez. Takvim dışı kaynaklarda `onlyVideo` (Havuz ayrıca görsel üretmez).
- Uygulamada video (ücretsiz): `makeAiVideo` her sahne için mevcut görsel zinciriyle (`generateImage`, `imagePromptOf`/`stockQueryOf`) dikey görsel üretir; yerel modül `modules/agently-video` (Swift, AVFoundation: `renderSlideshow`) görselleri Ken Burns yakınlaşma + alttan karartma + ekran yazılarıyla 1080×1920 30 fps H.264 MP4'e çevirir (`slidePlan`: açılış 3 sn, sahne başı 4 sn, kapanış 3,5 sn + acente adı). Sahne görselleri video sonrası silinir. `concatVideos` (AVMutableComposition) ileride üretilen video parçalarını birleştirmek için hazır.
- Yerel modül yalnızca EAS/TestFlight derlemesinde vardır (`requireOptionalNativeModule`); Expo Go'da ve web'de ekran istemleri gösterir, "Hazır videonuzu ekleyin" çalışır. Modül bu ortamda (Linux) derlenemediği için ilk EAS derlemesinde Swift hatası çıkarsa düzeltilecek.
- Gemini Veo (ücretli, isteğe bağlı) henüz bağlanmadı: ikinci el kaynaklara göre Gemini API'deki Veo 3.1 önizleme modelleri 22 Ekim 2026'da kapanmış, yerine "Gemini Omni Flash" gelmiş; resmî belgeye (ai.google.dev) erişilemediği için istek biçimi doğrulanamadı.

## Ücretli video modelleri (Aralık 2026)
- `src/lib/videoModels.ts` (saf, testli: `tests/videoModels.test.ts`): 10 model. fal.ai üzerinden (tek anahtar, kuyruk API'si `queue.fal.run/<uç nokta>` → `status_url`/`response_url`, başlık `Authorization: Key …`): Wan 2.7, MiniMax H3 Max Turbo, LTX 2.3, Kling 3.0 Standard, Seedance 2.0 Fast, Sora 2, Kling 4.0, Seedance 2.5, Veo 3.1. HeyGen doğrudan (`/v2/video/generate`, durum `/v1/video_status.get`, `X-Api-Key`): konuşan avatar senaryoyu Türkçe seslendirir (`narrationOf`); avatar ve ses `/v2/avatars`, `/v2/voices` listesinden seçilir.
- Uç nokta kimlikleri ve parametreler fal model sayfalarından (arama sonuçları) alındı, gerçek anahtarla denenmedi. Süre metin olarak gider (Veo "4s"); 422 dönerse yalnızca istemle bir kez daha denenir. Fiyatlar yaklaşık (720p, $/sn), onay penceresinde tahmini ücret.
- Akış (`features/video/videoGenService.ts`): birleştirme modülü varsa (TestFlight) her sahne ayrı parça, aynı anda üretilir ve `concatVideos` ile birleştirilir; yoksa (Expo Go) tek parça çok sahneli istem (`multiShotPrompt`). İptal düğmesi, 15 dk zaman aşımı, yarım kalan parçalar silinir. Ekran yazıları bu videolara eklenmez.
- Anahtarlar Keychain (`secret_video_fal_key`, `secret_video_heygen_key`), ayarlar `video_models` (görünen modeller, HeyGen avatar/ses). Ekran `src/app/video-modelleri.tsx`; Video hazırla 3. adımda model seçimi.
- Buzzy'nin herkese açık API'si yok (yalnızca web uygulaması; altında Seedance/Kling kullanıyor), eklenmedi.


## Gündem: son dakika ve ayrıntılı konular (v30)
- Yeni konular: **Son dakika**, Trafik ve yol (şehir), Ekonomi ve fiyatlar, Sigorta sektörü (`TrendTopic`); yeni türler `trafik/ekonomi/sigorta` (`classifyTrend`). Eski ayarlara yeni konular otomatik eklenir; `serializeTrendPrefs` `known` alanıyla kaydeder, sonra kapatılan konu kapalı kalır.
- Son dakika kaynağı Konularım'dan seçilir (`BREAKING_SOURCES`: TRT Haber, Anadolu Ajansı, NTV, Google Haberler; varsayılan TRT Haber). `parseFeed` RSS ve Atom okur ("SON DAKİKA:" öneki atılır, özet `news_title`'a), son `BREAKING_HOURS` (6) saat. Siteye ulaşılamaz ya da akış boşsa Google Haberler'in "son dakika" araması kullanılır ve uyarı gösterilir. Akış adresleri bu ortamdan doğrulanamadı (ağ kapalı); yedek her zaman devrede.
- `trends.feed` (v30) haberin son dakika akışından geldiğini tutar. Gündem ekranında "Tümü"nde en yeni 3 son dakika haberi üstte ayrı bölümde (saat + "x dk önce"), "Son dakika" filtresinde tümü en yeni önce. Süresi geçen yalnız son dakika haberleri listeden düşer. Hassas haberler (siyaset, ölüm, suç) yine gizli bölümde.
- Habere özel görsel istemi (`src/lib/newsVisual.ts`): "İçerik hazırla" açılınca `newsScenes` yapay zekâya habere ve seçilen tona göre 3 İngilizce sahne yazdırır (olayı değil acentenin mesajını gösterir; hasar, yaralı, yazı, logo, bayrak, gerçek kişi yok; `parseNewsScenes` uygunsuz sahneyi atar). Yazılamazsa konu grubuna göre hazır sahneler (deprem, sel, kar, yangın, fırtına, sıcak, trafik, akaryakıt, ekonomi, sağlık, eğitim, spor, şehit, sigorta, genel). Sahneler düzenlenebilir; ton değişince yeniden yazılır. `prepareFromTrend` sahneleri `saveDayScenes` ile o günün sahneleri yapar, görseller bunlarla üretilir. Son dakika metin notu: yalnızca haberde yazan kullanılır, tahmin/sayı eklenmez.
- GitHub bildirim görevi son dakika akışını okumaz (bildirim gürültüsü olmasın); yeni Google Haberler aramaları (trafik/ekonomi/sigorta) onda da okunur ama bildirim üretmez.
- **Anasayfa sırası (Aralık 2026):** "Geçmişte bugün" artık açılır/kapanır panel (`PanelId 'gecmis'`, varsayılan kapalı; kapalıyken "N paylaşım · X yıl önce" özeti) ve "Bu hafta"nın altında. Geçmiş ekranında aynı kart açık gelir ve "Tüm geçmiş paylaşımlar" bağlantısı gösterilmez.
- **Instagram aktarımı (uygulama kapalıyken)**: `INSTAGRAM_AKTARIM.md`. Saf mantık `src/lib/social/igMirror.ts` (içe aktarma yok; GitHub betiği de kullanır, testli): aday seçimi (uygulama kimliği, 8 dk–24 saat, görselli, video değil), görseller (`imagesOf`, en büyük boy `/{photo}?fields=images`), aynı metin kontrolü (`findOnInstagram`, hashtag/boşluk farkı yok sayılır, son 48 saat). Uygulama: Instagram ekranında "Aktarım anahtarını kopyala" (`mirrorSecretText`: Sayfa, IG, uygulama kimliği `/app`, Sayfa anahtarı); `publishInstagram` önce Instagram'da aynı metin var mı bakar; Hazır ekranı `confirmInstagramMirror` ile aktarılmış gönderiyi "Paylaşıldı" + saat olarak işaretler.

## Yapay zekâ modelleri: Görsel / Video / Metin sekmeleri ve kullanım sınırları (Aralık 2026)
- `AiSection` sekmeli: Görsel (görsel sırası, denetim, akıllı sıra, oranlar), Video (görsellerden video + açık video modelleri, anahtar durumu, aylık ücretli video sayacı; Video modelleri ekranına gider), Metin (metin sırası). Ortak hizmetler (Gemini, Zhipu, fal.ai) ilgili her sekmede görünür, anahtar bir kez girilir.
- Kullanım sınırı (`src/lib/ai/limits.ts`, ayar `ai_limits`): her hizmetin ekranında "Günde en fazla" / "Ayda en fazla". Günlük sınır yapılandırmadaki tahmini sınırın yerine geçer (`effectiveModel`); aylık sınır `ai_spend` satırlarından o ayın tüm isteklerini sayar (`monthlyExhausted`), dolunca hizmet ay sonuna kadar atlanır. `loadAiState` ve üretim zinciri ikisini de uygular.
- Ücretsiz haklar: `aiModels.json` `freeTier` (metin, yenilenir mi, kaynak, kontrol ayı) — Groq, Gemini (metin; görselde API ücretsiz kotası yok gibi), OpenRouter, Cloudflare (10.000 neuron/gün), Zhipu, Stability (tek seferlik). Hizmet ekranında yeşil kartta gösterilir. Ücretli görsel/video sağlayıcılarının çoğunda yenilenen ücretsiz API hakkı yok (yalnızca tek seferlik deneme kredisi).
- Ücretsiz video: `cogvideox-flash` (Zhipu, `open.bigmodel.cn/api/paas/v4/videos/generations` + `async-result/{id}`; alan kabul edilmezse yalnızca istemle yeniden denenir; parçalar sırayla). Anahtar görseldeki Zhipu CogView anahtarıyla ortak. Eski ayarlara otomatik eklenir (`known`). Parametreler bu ortamdan doğrulanamadı.
- fal.ai video anahtarı ayrıca girilmediyse görseldeki fal.ai anahtarı kullanılır (`getVideoKey`).
- Aylık ücretli video sınırı: `VideoModelPrefs.monthlyMax` (varsayılan 10, boş = sınırsız), sayaç `video_usage` (ay, adet, tahmini ücret). Ücretsiz modeller sayılmaz.
- **Facebook doğrulama düzeltmesi (Aralık 2026):** Önceki `confirmScheduledFacebook` tek görselli planlı gönderide fotoğraf kimliğine `is_published` sorup "(#100)" hatası alıyor ve kaydı silinmiş sanıp temizliyordu (Paylaşım sonucunda Facebook satırı kayboluyordu). Artık Sayfanın `published_posts` listesine bakılır (`matchFacebookPost`: gönderi/fotoğraf kimliği ya da aynı metin + planlanan saat −1/+2 gün); bulunursa durum "published", gerçek gönderi kimliği ve Facebook'un yayın zamanı (`fb_at`) kaydedilir. Hata olursa hiçbir kayıt silinmez. Durumu kaybolmuş (null) son 14 günlük içerikler de böyle geri bulunur. `publishFacebookNow` saati 15 dakikadan az geçmiş planlı gönderiyi silip yeniden göndermez.
- **Havuz > Onaylandı > Paylaşılanlar** açılır/kapanır; her açılışta (ekrandan çıkınca) kapalı gelir, başlıkta adet.

## Tekrar eden görseller (çift görsel)
- Aynı görselin karusel/albümde iki kez paylaşılması engellenir: `src/lib/imageSimilarity.ts` (saf, testli) görseli 32×32 gri parmak izine indirir; aynı fotoğrafın farklı boyutlu/sıkıştırmalı kopyası "aynı", aynı şablonda yalnızca yazısı farklı slayt "farklı" sayılır (ortalama fark < 4 ve belirgin farklı piksel < %0,5). `features/media/dedupeImages.ts` (`dedupeFiles`) telefonda ImageManipulator + `lib/png` ile çalışır; okunamayan görsel her zaman kalır.
- Kullanıldığı yerler: Facebook gönderisi (`createFacebookPost`; tek görsel kalırsa normal fotoğraf gönderisi), Instagram (`publishInstagram`), LinkedIn, geçmiş paylaşım kaydı (`store`), yeniden paylaşım (`repostPast`).
- `repairDuplicateImages` (bir kez, bayrak `media_dedupe_v1`, uygulama açılışında NotificationBridge'den): geçmiş paylaşım kayıtları ve henüz paylaşılmamış içeriklerdeki tekrarları düzeltir (fazla dosya silinir; Facebook planı imza değiştiği için temiz hâliyle yeniden kurulur); zaten paylaşılmış olanları `media_dedupe_report` ayarına yazar ve bir uyarıyla adlarını gösterir (Facebook/Instagram'daki gönderi uygulamadan değiştirilmez).

## Metinlerin altında iletişim satırları
- Tüm paylaşım metinlerinde (Facebook, Instagram, LinkedIn, Kopyala/Paylaş) açıklamadan sonra, etiketlerden önce: `📱 WhatsApp: <Acente bilgileri telefonu>` ve `🌐 <web sitesi>` (`contactLines`, `captionOf(p, contact)`; testli). Metne kalıcı yazılmaz, paylaşım anında eklenir; numara/site değişirse tek yerden değişir.
- Metinde aynı numara (rakamlarına göre) ya da site zaten geçiyorsa o satır eklenmez. Boş bilgi yazılmaz.
- Açma/kapama: Ayarlar > Acente bilgileri > "Metinlerin altına ekle" (ayar `caption_contact`, varsayılan açık; `features/content/captionContact.ts`).
- Facebook planı imzası metne bağlı olduğundan planlı gönderiler bir kez yeni metinle yeniden kurulur. Instagram/Facebook'ta "zaten paylaşılmış mı" eşleştirmesi hem satırlı hem satırsız metinle denenir (eski paylaşımlar için).
- WhatsApp'ın gerçek logosu düz metinde yok; 📱 kullanılır.

## Instagram hashtag sınırı
- Instagram'ın gönderi başına hashtag sınırı Aralık 2025'te 30'dan 5'e indirildi (haberlere göre; Instagram yardım sayfasında doğrulanamadı). `MetaConfig.igMaxTags` (varsayılan `IG_DEFAULT_MAX_TAGS` = 5; Sosyal medya hesapları > Instagram > "Hashtag sınırı": 5/10/30). Facebook ve LinkedIn'de sabit sınır yok.
- Sayım `countHashtags` (metin + hashtagler + gündem etiketleri, farklı etiketler). İçerik ekranında (`hazir/[id]`) sınır aşılırsa uyarı kartı ("Hashtagleri düzenle", "İlk N kalsın" = `trimTagsToLimit`, gündem etiketleri hashtag alanına katılır), hashtag satırının altında "N hashtag · Instagram sınırı 5", Paylaş / Elle paylaş öncesi uyarı (Düzenle / İlk N kalsın / Böyle paylaş / Vazgeç). Havuz listesinde " · N hashtag (Instagram en fazla 5)".
- Düzenlenmezse fazlası (sondakiler) yalnızca Instagram metninden çıkarılır (`limitCaption(caption, igMaxTags)`); GitHub aktarımı anahtardaki `maxTags` ile (eski anahtarda 5).

## Metin kalitesi: ilk cümle, arama kelimeleri, doğallaştırma
- `src/lib/ai/humanize.ts` (saf, testli): `humanizeText` (görünmez karakter, uzun tire → virgül, kıvrık tırnak → düz, "!!" → "!", baştaki selamlama ve cümle başı kalıp ifadeler atılır) — `cleanPostText` içinde, tüm üretilen metinlere uygulanır. `feedPreview` (akışta "… devamı"ndan önce görünen ~125 karakter / ilk satır), `feedHints` (selamlama, hashtag ile başlama, uzun ilk cümle).
- İstemler: `HOOK_RULE` (ilk cümle kısa, dikkat çekici, selamlamasız), `CLICHE_RULE`, `searchRule(place)` (1-2 arama ifadesi, ör. "Ankara kasko"; anma/dini/milli günlerde yok). Özel gün metni, ürün metni, yeniden paylaşım metninde. Bölge `placeFor`: Hashtag ayarlarındaki konum, yoksa adresten il, ilçe.
- İçerik ekranında "Akışta görünen kısım" kutusu ve ipuçları.
- Fikir kaynağı: github.com/Jakeschincariol/instagram-agent-skill (MIT; yalnızca fikirler Türkçeye uyarlandı, kod alınmadı).

## Kanca (ilk cümle) seçimi: 3 puanlı seçenek
- `src/lib/ai/hooks.ts` (saf, testli): 13 Türkçe kanca kalıbı (`HOOK_FORMULAS`: soru, sık yapılan yanlış, bilmeniz gerekenler, en sık hata, kontrol çağrısı, varsayımsal an, fark, kısa uyarı, kısaca nedir, siz de mi, gündemden köprü, benzetme, adım adım). Kurallara uyarlandı: uydurma istatistik, örnek müşteri hikâyesi, kesin vaat yok ("varsayımsal an" "siz" diliyle).
- `scoreHook(text, mode, topic)` 0–100 ve Türkçe notlar: uzunluk (gönderi 125, video 60), merak, konunun açıkça geçmesi, somutluk ("3 şey" gibi madde sayısı +; rakam/oran − "doğru ve kaynaklı değilse çıkarın"), selamlama/kalıp ifade/hashtagle başlama/tamamı büyük harf/fazla ünlem −. Yasaklı ifade varsa 0 ve gösterilmez.
- `buildHookRequest` (JSON, 3 farklı kalıp; "gündemden köprü" ve "benzetme" yalnızca gündem konusunda), `parseHooks`, `fallbackHooks` (yapay zekâ yoksa hazır kalıplar), `rankHooks` (tekrarsız en iyi 3), `applyHook` (seçilen kanca ilk cümlenin yerine, ayrı satır).
- `features/hooks/hookService.ts` (`suggestHooks`), `HookPicker.tsx`: İçerik ekranında "Akışta görünen kısım" altında "İlk cümle için 3 kanca öner" (seçilince metne kaydedilir); Video hazırla'da "Açılış yazısı" altında "Açılış için 3 kanca öner" (senaryonun kancası değişir).
- Gündemden hazırlanan içerik: konunun kendi etiketi (`trendHashtag`, ör. "GTA 6" → #GTA6; 4 kelimeden uzun haber başlıklarında yok) onayda tek gündem etiketi olarak eklenir (`features/trends/trendTag.ts`, ayar `trend_tag:<dayId>`).

## Popüler kültür gündemi (oyun, film, dizi, konser, viral)
- `trends.ts`: yeni tür `kultur` (kelime listesi `POP`; afet/spor/sigorta/trafik önce gelir), yeni konu `kultur` ("Popüler kültür"; eski ayarlara açık eklenir — `known` listesinde yoksa), ülke geneline girmez. Google Haberler araması (fragman, çıkış tarihi, vizyon, konser, yeni sezon, viral, oyun). `relevance` 42/50.
- `POP_RULE` (trendNote'a eklenir): yapımın adı yalnızca metinde; logo, karakter, afiş, ekran görüntüsü, slogan, müzik yok; doğrulanmamış bilgi (çıkış tarihi, fiyat) yok. Görsel sahne isteminde de aynı kural; hazır sahneler `kultur` grubu (markasız kumanda, sinema salonu, konser kalabalığı).
- `src/lib/trendAngles.ts` (saf, testli): `buildAngleRequest` → 3 fikir (esprili / bilgilendirici / ciddi; başlık, fikir, ilk cümle, ilgili ürün). Ölüm/afet/şiddet/siyaset/şehit konularında espri yok (hassas konular zaten listelenmez). `fallbackAngles` (yapay zekâ yoksa), `angleNote` (seçilen fikir günün notuna eklenir; metin ve senaryo buna göre yazılır).
- Gündem ekranı: popüler kültür kartında "İçerik hazırla" → 3 fikir kartı → seçince görsel başlığı ve sahneler → "Gönderi hazırla" (Havuz) ya da "Reels hazırla (otomatik video)".
- Reels: `prepareFromTrend(..., angle)` → `/video?id&start&auto=1`. Video ekranı senaryoyu yazar ve videoyu kendiliğinden ücretsiz yolla üretir: anahtarı olan ücretsiz model (CogVideoX-Flash, `pricePerSec === 0`, onaysız) yoksa uygulamada görsellerden (TestFlight). Ücretli modeller yalnızca kullanıcı seçerse ve tahmini ücretli onaydan sonra. Yalnızca video (ayrıca görsel üretilmez).
- Kullanılmayan öneri `POP_EXPIRE_HOURS` (48) saat sonra "Gizlenen, hassas ve süresi geçen konular"a iner (`isExpiredPop`).
- Bildirim (GitHub görevi): `pickPopAlerts` — hassas olmayan, en az 20 bin aranan, daha önce bildirilmemiş konu, her çalışmada en fazla 1: "Bugün gündemde X" → dokununca `/gundem?fikir=<id>` ve fikirler kendiliğinden açılır. `GUNDEM_KONULAR`'a `kultur` eklendi (boşsa hepsi).
- Hazır video senaryosu: gündem notundaki talimat cümleleri ekran yazısı olmaz; seçilen fikrin ilk cümlesi (≤60) açılış yazısı olur (`suggestedHook`).

## Sektörde öne çıkanlar (Instagram hashtag araması)
- `src/lib/social/hashtagSearch.ts` (saf, testli): `normalizeTag`, haftalık sınır (`HASHTAG_WEEK_LIMIT` 30 farklı etiket / kayan 7 gün; tekrar sorgu sayılmaz; `parseTagUsage`, `canQueryTag`, `recordTag`, `remainingTags`, `nextFreeAt`), `hookOf` (açıklamanın hashtag'siz ilk cümlesi, ≤125), `detectFormula` (kanca kalıbını tahmin eder; `HOOK_FORMULAS` kimlikleri), `parseTopMedia`, `rankSectorPosts` (beğeni + 2×yorum, tekrarsız, en fazla 15), `patternNote` (kopyalama yasağıyla içerik notu), `isPermissionError`.
- `features/social/hashtagService.ts`: `searchSector` → `GET ig_hashtag_search?user_id&q` + `GET {id}/top_media?user_id&fields=id,caption,media_type,like_count,comments_count,permalink,timestamp&limit=25` (sayfa anahtarıyla, `graphRead`). Etiket kullanımları `ig_tag_usage`, sonuçlar `ig_tag_cache` (6 saat önbellek; yalnızca ilk cümle, sayılar, bağlantı — tam metin ve hesap adı saklanmaz; API zaten kullanıcı adı vermez, görüntülenme sayısı yok). `prepareFromPattern` bugüne içerik açar (not: kalıp + "örnek, kopyalama").
- Gündem ekranı `SectorTrends`: #kasko, #sigorta, #trafiksigortası ve varsa gündemdeki popüler kültür konusunun etiketi (ör. #gta6). Kart: etiket, kalıp adı, beğeni/yorum, tür, ilk cümle, "Gönderiyi aç", "Bu kalıpla bizimkini yaz" (konu düzenlenir → Havuz).
- DENENMEDİ: Meta'ya bu ortamdan erişim yok. Meta belgelerine göre "Instagram Public Content Access" özelliği ve `instagram_basic` izni için uygulama incelemesi (App Review) gerekir; izin yoksa ekranda bu açıklama gösterilir. 16 Şubat 2027'den itibaren top_media sorgu başına en fazla 200 sonuç ve Reels de dönecek (Meta duyurusu).

## Okunabilirlik: açık temada soluk yazı rengi
- `textTertiary` (açık tema) `#8A94A6` → `#636D80`: küçük yazılarda (beğeni sayısı, "son arama", ipuçları) kontrast 2,7–3,1 idi; WCAG AA küçük yazı için 4,5 ister. Yeni renk arka plan/kart/soluk kutuda 4,8 / 5,2 / 4,6. Koyu tema zaten uygundu (4,2–5,2).
- Kaynak fikir: github.com/nextlevelbuilder/ui-ux-pro-max-skill (MIT) "pro-rules" kontrol listesi; eklenti kurulmadı.

## Video kurgusu (Remotion olmadan, telefonda)
- Yerel modül (`modules/agently-video/ios/AgentlyVideoModule.swift`, yalnızca AVFoundation/UIKit): sahne geçişleri (`transition`: fade yumuşak / slide kaydırma / zoom yakınlaşma / none kesme; sahnenin son 0,5 sn'sinde, toplam süre değişmez, yumuşak hızlanma), ekran yazısı aşağıdan yükselerek belirir, marka rengiyle yazının üstünde uzayarak beliren vurgu çizgisi (`accent` #RRGGBB), sağ üst köşede logo (`logo`, oran korunur, en fazla genişliğin %18'i), üstte hikâye gibi sahne ilerleme çubuğu (`progress`, marka rengi yoksa beyaz). Aynı görsel birden çok sahnede tek kez hazırlanır.
- `src/lib/video.ts`: `VideoStyle`, `DEFAULT_VIDEO_STYLE` (yumuşak, marka rengi, logo, ilerleme çubuğu açık), `parseVideoStyle`, `slideshowStyleOptions` (geçersiz renk ya da logo yoksa gönderilmez; testli). Ayar `video_style` (`getVideoStyle`/`saveVideoStyle`); `makeAiVideo` profildeki ana renk ve logoyu kullanır.
- Video hazırla > "Ücretsiz · görsellerden" seçiliyken "Kurgu" bölümü: geçiş seçimi, Marka rengi / Logo / İlerleme çubuğu anahtarları.
- Swift kodu bu ortamda derlenemedi (Xcode yok); ilk TestFlight derlemesinde denenmeli. Eski sürüm yüklü telefonda yeni seçenekler yok sayılır.

## Havuz: görselden animasyon (Reels)
- Havuz'daki içerik ekranında seçili görselin altında "Animasyon yap (Reels)" (yalnızca kullanıcı isteyince; ücretsiz, telefonda — TestFlight). `animateImage` (videoService): görselden ~7,5 sn 9:16 video (`animationPlan`: başlık + alt başlık 4 sn, "Sorularınız için bize ulaşın" + acente adı · telefon 3,5 sn; anma/dini/milli günlerde tek sahne, çağrı yok), Video kurgusu ayarları (geçiş, marka rengi, logo, ilerleme çubuğu) uygulanır.
- Sonuç günün alternatiflerine video olarak eklenir (`source: external`, `providerName: 'Animasyon'`, etiket "Animasyon · görselden, uygulamada üretildi") ve ona geçilir; görsel silinmez. Seçilip onaylanırsa görselin yerine Reels olarak paylaşılır (mevcut video onay akışı).
- Kullanıcı kararı (Aralık 2026): yalnızca ücretsiz animasyon; 3 görselden video ve yapay zekâ ile canlandırma şimdilik yok.
- **Üret kartı (içerik ekranı):** görselin altında "Üret" kartında üç düğme: Görsel üret (mevcut alternatiflerin yerine 3 yeni görsel, `regenerate`), Animasyon üret (yukarıdaki ücretsiz animasyon; Expo Go/Android/web'de pasif ve açıklamalı), Video üret (Video hazırla ekranını bu gün seçili açar: `/video?id&start`; ücretli modelde önce tahmini ücret, sonuç `addVideoToDay` ile alternatiflere eklenir). Görsel bulunamayan günde de "Video üret" düğmesi var.
- **Sözlük terimi ekranında da Üret kartı** (`sozluk/[id]`): Görsel üret (görsel yoksa günü sıranın başına alıp üretimi başlatır, Havuz'daki gün ekranını açar), Animasyon üret (görsel varsa ilkinden ücretsiz animasyon; yoksa önce görsel), Video üret (`/video` bu terimin günüyle). Havuz yalnızca önümüzdeki 30 günü (`PRODUCTION_DAYS`) ürettiği için terimin bu pencerede tarihi yoksa onayla öne alınır: `planTermForward` (`forwardSlot`: görseli/onaylı paylaşımı olmayan ilk seri tarihi) + `moveTermTo` (`shiftTerms`: sonraki terimler sırasını koruyarak birer tarih kayar; terimin eski yeri varsa kayma orada biter). Ekran tarihi `glossary_slots`'tan okur (parametre eski olabilir).
- **Erken üretim + Önemli günler'de Üret** (Aralık 2026): Önemli günler listesinde satıra dokununca gün ekranı (`gun/[id]`, sonraki tarihle) açılır: açıklama, görsel sahneleri (istemler) ve ortak `ProduceCard` (`features/pool/ProduceCard.tsx`; sözlük ekranı da kullanır). Gün 30 günden uzak olsa da üretilir: `loadPoolOccurrences` = önümüzdeki 30 gün + Havuz'da kaydı/görseli olan daha uzak günler (kapatılan günler hariç); motor ve `usePoolData` bunu kullanır, böylece erken üretilen gün Havuz'da görünür ve onaylanınca kendi tarihine planlanır. Kapalı ya da tarihi belli olmayan günde kart yerine açıklama; kaydedilmemiş sahne varsa önce kaydetmesi istenir. Sözlükte tarihi olan terim artık öne alınmadan kendi tarihinde üretilir; yalnızca tarihsiz terim öne alınır. `SwitchRow`'a isteğe bağlı `onPress`.

## Her paylaşım hikâyede de
- Instagram hikâyesi (`igStory`, önceden varsayılan kapalıydı) ve yeni Facebook Sayfası hikâyesi (`fbStory`, varsayılan açık) bir kez açıldı (`enableStoriesOnce`, bayrak `stories_default_v1`; kullanıcı Sosyal medya hesapları > Facebook bölümünden kapatabilir). Hikâye görseli onayda üretilen 9:16 hikâye şablonu (`storyFile`).
- Facebook hikâyesi (`shareFacebookStory`): hikâye görseli yayınlanmamış fotoğraf olarak yüklenir → `POST /{page}/photo_stories` (photo_id). Facebook hikâye planlamaya izin vermediği için gönderi yayınlandıktan sonra bir kez paylaşılır: Paylaş (hemen) sonrası, Instagram yayını sonrası, planlı gönderinin yayınlandığı doğrulanınca ve uygulama açılınca/öne gelince (`catchUpFacebookStories`). Gönderiden 6 saatten (`FB_STORY_MAX_DELAY_HOURS`) sonra paylaşılmaz (`shouldShareFacebookStory`, testli). Paylaşılan hikâye `fb_story:<postId>` ayarıyla işaretlenir (tekrar yok). Hata olursa Paylaş sonucunda not olarak gösterilir.
- Videolarda hikâye yok (Instagram videoları elle paylaşılıyor). GitHub Instagram aktarımı (uygulama kapalıyken) hikâye paylaşmaz. Facebook hikâyesi Meta'ya erişim olmadığı için DENENMEDİ.

## Gözden geçirme (Aralık 2026) ve kurulum sihirbazı güncellemesi
- Sihirbaza yeni ana adım **Paylaşım** (Şablonlar ile Kaynaklar arası; artık 5 ana adım): 
  - **Gündem** (`TrendSection`, `gundem`): şehir + takip edilen konular (popüler kültür dahil). Konu sırası ve açıklamaları `TOPIC_ORDER`/`topicHint` (lib/trends) — Gündem ekranı da bunları kullanır. Şehir eki ses uyumlu (`inCity`: Ankara'da, İzmir'de, Sivas'ta).
  - **Paylaşım tercihleri** (`ShareSection`, `paylasim`; Ayarlar > Hesaplar'da da var): Instagram/Facebook hikâyesi, Instagram hashtag sınırı, video kurgusu (geçiş, marka rengi, logo, ilerleme çubuğu). Hesap bağlı değilse `share_defaults` ayarına yazılır ve `connectPage` bağlanınca uygular (`getShareDefaults`/`saveShareDefaults`, `parseShareDefaults` testli); bağlıysa doğrudan Meta ayarına.
- Düzeltmeler:
  - Facebook hikâyesi: yayın zamanı (`fbAt`) bilinmeyen eski gönderilerde paylaşılmaz (önceden "şimdi" sayılıyordu; ilk açılışta eski gönderilerin hikâyesi paylaşılabilirdi). Planlı gönderide Facebook'un verdiği zaman oluşturma anı olabileceğinden planlanan saat (geçmişteyse) de dikkate alınır, geç olanı esas.
  - Hashtag araması: Meta bulunamayan etiketi de haftalık 30 sınırından saydığı için arama yapılır yapılmaz sayılır.
  - Türkçe büyük harf: `textTransform: 'uppercase'` "i"yi "I" yapıyordu (BILDIRIMLER, HIKÂYE). `trUpperChildren`/`TrText` (components/trCase) metni tr-TR ile çevirir; AppText (overline) ve görsellerdeki "Güçlü" yazı stili (PostCanvas) düzeldi.

## Performans küçük resimleri ve telefona hazırlık kontrolü (Aralık 2026)
- Performans: "En çok etkileşim alanlar" satırlarında paylaşımın küçük resmi (`MediaThumb`, video ise oynat simgesi), dokununca paylaşım (`/hazir/[id]`) açılır; altında açılır "Diğer paylaşımlar (N)" listesi (yeniden eskiye). `StatRow.media`.
- Kontroller: `expo-doctor` 20/20 (ağ için `NODE_USE_ENV_PROXY=1`; ortama exp.host, api.expo.dev, reactnative.directory eklendi), `expo install --check` güncel, `expo prebuild --platform ios` (geçici kopyada) sorunsuz ve yerel video modülü (agently-video) otomatik bağlanıyor, Swift dosyası tree-sitter ile sözdizimi hatasız (tip denetimi Xcode'suz yapılamaz), iOS ve Android paketleri derleniyor, tüm ekranlar web'de hatasız açılıyor (44 rota + geçersiz kimlikli 24 rota).
- Lint (eslint-config-expo, geçici kopyada): hook sırası hatası yok. Düzeltilenler: render içinde tanımlanan bileşenler modül düzeyine taşındı (takvim Dot/Legend, PriceCard Row, MetaConnect Step, performans Stat/Bar/PostRow; reklam ImageRow çağrıya çevrildi) — her çizimde yeniden yaratılıp resimlerin titremesi önlendi; tanımından önce kullanılan değişkenler (havuz animasyon etkisi, video otomatik Reels etkileri) sıraya alındı; kullanılmayanlar silindi. `app.json`'dan yinelenen `ios.config.usesNonExemptEncryption` kaldırıldı (infoPlist'te var).
- Geçersiz/eksik bağlantı (eski bildirim, silinmiş içerik): boş ekran ya da çökme yerine `NotFound` ("Bulunamadı" + Geri dön) — dışarıdan görsel ve metin düzenle (parametresiz açılınca çöküyordu), gün, geçmiş paylaşım, sözlük, ürün, istem, galeri (olmayan sayfaya geri dönmeye çalışıyordu), paylaşım, yapay zekâ hizmeti, ayar/içerik bölümü.
- Telefona kurulum hâlâ Apple Developer üyeliği + `eas init` / `eas build` / `eas submit` gerektirir (TESTFLIGHT.md). `eas init` yapılmadan gündem bildirim kimliği (projectId) alınamaz.

## Android uyumluluğu (Aralık 2026)
- Karar: iPhone'da Expo Go ile (bilgisayar + aynı Wi-Fi) devam; Apple Developer üyeliği yok. Expo Go, EAS Update ile yayınlanan sürümleri açamadığı için (runtimeVersion) bilgisayarsız Expo Go mümkün değil. Android için ayrı kurulabilir uygulama (APK).
- `app.json` > `android.package: app.agently.android`; Android simgeleri Agently simgesinden üretildi (önceden Expo şablonuydu): `android-icon-foreground/background/monochrome.png`, bildirim simgesi `notification-icon.png` (beyaz siluet), `expo-notifications` eklentisi (simge, renk, varsayılan kanal `default`). Gereksiz izinler engellendi (mikrofon, kamera, ses dosyaları, diğer uygulamaların üstünde gösterme).
- `eas.json` > `preview`: Android APK (`eas build -p android --profile preview`).
- Kullanıcı kararı (Aralık 2026): APK her değişiklikte değil, yalnızca kullanıcı "APK üret" dediğinde derlenir.
- Bildirim kanalı: Android 13+ kanal olmadan izin penceresi açmaz → `ensureNotificationPermission` önce `default` kanalını kurar; tüm zamanlanmış bildirimler `channelId: 'default'` (gündem push'u da bu kanala gelir).
- Tarih/saat: `DateField` (components) — iOS'ta compact seçici, Android'de dokununca açılan pencere (tarih+saat modunda önce tarih sonra saat). Önceden 7 ekranda Android'de seçici ekran açılınca kendiliğinden açılırdı, "datetime" modu Android'de yoktu; reklamda Android'de tarih değiştirilemiyordu.
- Seçenek menüsü: Android uyarı penceresi en fazla 3 düğme gösterir → `ActionMenuHost` (kök düzende, iOS dışı) alttan açılan menü çizer; `showActionMenu` onu kullanır. Hashtag uyarısı (4 düğme) da menüye çevrildi.
- Klavye: Android'de kenardan kenara (edge-to-edge) zorunlu olduğundan pencere küçülmez → `KeyboardAvoidingView behavior="padding"` her iki platformda (Screen, Meta kurulum). Telefonda denenmedi.
- Yerel video modülü yalnızca iOS (`platforms: apple`); Android'de animasyon/uygulamada video üretimi kapalı görünür (`isVideoRenderAvailable` false), diğer her şey çalışır.
- Android'de gündem push bildirimi için ayrıca Firebase (FCM) anahtarının EAS'e yüklenmesi gerekir; yerel bildirimler (paylaşım hatırlatmaları) için gerekmez.
- Expo projesi: `@erdemelibol06/agently` (projectId 89195047-…). Hesap ve kimlik `app.config.js` ile yalnızca EAS derlemesinde eklenir (`EAS_BUILD` ya da yerelde `AGENTLY_EAS=1`): Expo Go verileri proje kimliğine göre sakladığı için app.json'a yazılırsa iPhone'daki Expo Go'da veriler görünmez olabilir. Derleme: `AGENTLY_EAS=1 eas build -p android --profile preview`.

## Gündem: açılır kapanır bölümler (Aralık 2026)
- Haberler konu bölümlerinde (`trendSections`, `TOPIC_ORDER` sırası; "Tümü"nde bir haber yalnızca ilk konusunda, son dakika en yeni önce). Bölüm başlığı dokununca açılır/kapanır; varsayılan hepsi kapalı, tek konu çipi seçilince o bölüm açılır. 3'ten çok haberli ve birden çok türlü bölümde alt başlıklar (`kindGroups`: Okul/kar tatili, Şehit, Hava/afet, Trafik, Ekonomi, Sigorta, Spor, Popüler kültür, Genel), her biri ayrıca açılır/kapanır. "Tümünü aç / Tümünü kapat" düğmesi. Bildirimden açılan haber kapalı bölümdeyse bölüm ve alt başlık kendiliğinden açılır. Çiplerdeki sayılar konudaki tüm haberler; bölüm sayıları tekrar elendikten sonraki sayı.

## Görsel istemleri ekranı sadeleştirildi (Aralık 2026)
- Liste (`istemler/index`): "Görsel istemi nedir?" kartı (tanım, örnek, 3 adım); ürün satırında grup sayıları ("6 genel · 11 teminat · 3 hasar sahne").
- Ürün (`istemler/[id]`): "Nasıl çalışır?" kartı paylaşım konusu → sahne listesi eşlemesini ürünün kendi konu adlarıyla gösterir ("Kasko neleri kapsar? › Teminat sahneleri"). Gruplar açılır/kapanır kartlar (varsayılan Genel açık), her grupta "Kullanıldığı paylaşımlar" ve sade açıklama. Sahneler okunur kartlar (`SceneItem`; ilk genel sahne "En çok kullanılan"); dokununca yalnızca o sahne düzenlenir (Tamam / Sil). "Türkçesini göster": İngilizce sahneler metin yapay zekâsıyla Türkçeye çevrilip `scene_tr_cache` ayarında saklanır (yalnızca gösterim; `buildSceneTrRequest`/`parseSceneTr`/`looksTurkish`, `features/products/promptTranslate.ts`). "İyi sahne nasıl yazılır?" ipuçları (kim/nerede/ne oluyor, yasaklar, örnek; Türkçe yazılabilir). Kaydedilmemiş değişiklik uyarısı.

## Instagram'da kaçan paylaşımlar (Aralık 2026)
- Sorun: Facebook planlı gönderiyi kendisi yayınlıyor; Instagram yalnızca bildirime dokununca ya da GitHub aktarımıyla gidiyordu. Kullanıcının deposunda `INSTAGRAM_AKTARIM` gizli değeri yoktu (görev günlüğü: "gizli değeri yok ya da bozuk"), bildirime de dokunulmayınca Instagram'a hiç gitmedi. Not: GitHub zamanlanmış görevi 10 dk yerine pratikte 1–2 saatte bir çalışıyor.
- Düzeltme: `publishDueReposts` artık normal içeriklerde de saati son 24 saat içinde geçmiş, `igStatus`/`liStatus` boş olanları (tek dokunuşla yayın açıksa) uygulama açılınca/öne gelince Instagram ve LinkedIn'de yayınlar. Instagram önce aynı metni arar (aktarım paylaştıysa tekrar yok); elle paylaşıldı diye işaretlenmiş ve Facebook'a uygulamadan gitmemiş içerik atlanır; hata alan yeniden denenmez.

## iPhone: üyeliksiz kurulum (SideStore, Aralık 2026)
- Kullanıcı ücretli Apple Developer üyeliği istemiyor, tek iPhone'da kullanacak. Çözüm: `.github/workflows/ios-ipa.yml` (elle çalıştırılır, macos-15, depo herkese açık → ücretsiz) `expo prebuild` + `xcodebuild archive` imzasız → `Agently.ipa`, Release `ios-son` (önceki silinir). `aps-environment` ve uygulama grubu yetkileri çıkarılır (ücretsiz kimlik vermez). SideStore ile kullanıcının Apple kimliğiyle imzalanıp kurulur; 7 günde bir yenileme. Rehber `IPHONE_KURULUM.md`.
- Sınır: Expo uzaktan bildirim (gündem push) çalışmaz; yerel bildirimler çalışır.
- Derleme notları: arm64 macOS makineleri (macos-15, macos-latest, macos-26) bu hesaba "capacity" nedeniyle hiç atanmadı; çalışan `macos-15-intel` (varsayılan). Orada en yeni Xcode 26.3; Xcode 16.x Expo 58'i derleyemiyor (swift-tools 6.2). Xcode 26.1–26.3 derleyicisi `expo-modules-jsi` (58.0.24) `JavaScriptObject.swift` içinde "sending 'slot' risks causing data races" hatası veriyor; `scripts/ios-patch-jsi.py` işaretçiyi `@unchecked Sendable` kutuyla taşır (davranış aynı). Swift 5 dil kipi denendi, başka hatalar verdi. İlk başarılı derleme 9 Aralık 2026 (16 MB); `modules/agently-video` Swift modülü de derlendi.

## Ürün görsel sahneleri: her ürün en az 30 (Aralık 2026)
- `sigortaUrunleri.json`'a 524 yeni İngilizce sahne eklendi (23 ürün, her biri 30–31): genel sahneler, teminat sahnelerinin aynı teminat adıyla alternatifleri (yeni teminat uydurulmadı; aynı adın sonuna eklenir), trafik/kasko için ek hasar anı sahneleri (yalnızca bu ikisinde "hasar" konusu var). Kurallar: kişiler arkadan/yandan/uzaktan, yazı-logo-plaka-ülke/şehir adı yok, bayrak/dini öğe yok, konunun ve teminatın dışına çıkılmaz. Yeni kayıtlar `"v": 2` taşır.
- Düzenlenmiş hazır ürünlere (`user_products`) yeni sahneler bir kez eklenir (`withAddedScenes`, ayar `product_scenes_v2`); kullanıcının sildiği eski sahneler geri gelmez. `MAX_PROMPTS` 12 → 60. "Türkçesini göster" çevirisi 10'arlı parçalarla (önbellek 1500). Test: her ürün ≥30 sahne.

## Web sürümü ve sunucu (Aralık 2026, sürüyor)
- Sunucu: Cloudflare Worker + D1 (`server/`), adres https://agently.acente-b5bb8c.workers.dev. Kullanıcı D1'i seçti (kartsız); görseller de D1'e.
- Güvenlik ve yayınlama ayrıntıları: `server/README.md`. Kurulum kodu kullanıcıya sohbette verildi; ilk passkey kaydından sonra geçersiz.
- Workers Assets yüklemesi ağ aracısı yüzünden 401 verdiği için web dosyaları D1'den sunuluyor.
- Kalan: uygulamanın web uyarlamaları (Web 2), telefon-web eşitleme (Web 3), sunucudan otomatik paylaşım (Web 4), sunucuda içerik üretimi ve bildirimler (Web 5).
- Web 2 (yapıldı): `*.web.ts` dosyaları Metro'da web için seçilir: `media.web.ts` (görseller sunucuda, /api/media), `secureStore.web.ts` (anahtarlar sunucuda AES-GCM), `notifications.web.ts` (sessiz), `backupService.web.ts` (yedek ZIP indir / telefondan alınan yedeği yükle). `src/lib/web/parity.check.ts` dışa aktarımların telefondakiyle aynı olduğunu derlemede denetler.
- Web'de dış adreslere giden her fetch `/api/proxy`'den geçer (`installWeb.web.ts`); CSP connect-src yalnızca 'self'. Alert.alert web'de tarayıcı pencereleriyle gösterilir. `exclusiveTx` (src/db/tx.ts) web'de olağan işlem kullanır.
- Web 3 (yapıldı): eşitleme `src/features/sync/` (SyncBridge: açılışta/öne gelince al, 45 sn'de bir ve arka plana geçerken gönder; çakışmada kullanıcıya sorulur). Sunucuda tek anlık görüntü (`/api/sync`, sürüm numaralı, 409 ile çakışma). Cihaza özel ayarlar `SYNC_LOCAL_SETTINGS`, önbellekler `VOLATILE_*` (değişiklik sayılmaz). Telefon: Ayarlar > Web ve eşitleme'de adres + 12 haneli kodla eşleşir (cihaz belirteci Keychain'de); görselleri yükler/indirir. Web'de aynı ekranda telefon ekleme, passkey, cihazlar, kurtarma kodları, güvenlik kaydı.
- Web 4 (yapıldı, Instagram): sunucu cron'u 5 dakikada bir Facebook'ta yayınlanan gönderileri Instagram'a aktarır (`server/src/automation.ts`, GitHub aktarımının aynısı). Ayar uygulamadan kendiliğinden gönderilir (`automationService.syncAutomation`); sunucu aktarımı açıkken uygulama bu gönderileri Instagram'a kendisi göndermez. GitHub INSTAGRAM_AKTARIM gizli değeri artık gerekmez.
- Yapılmayan: sunucuda içerik üretimi (üretim web/telefon açıkken yapılır), LinkedIn'e cihazlar kapalıyken paylaşım, web bildirimleri.

## Yedek: şifreli anahtarlar (10 Aralık 2026)
- Yedekleme > "Anahtarları ve bağlantıları da ekle": yapay zekâ anahtarları, Meta sayfa anahtarı + `social_meta`, LinkedIn, video (fal/HeyGen) anahtarları kullanıcının parolasıyla şifrelenip yedeğin `secrets` alanına yazılır (`src/lib/secretsBox.ts`: PBKDF2-SHA256 150 bin tur + AES-256-GCM, @noble). Parola dosyada yok; yanlış parola/değiştirilmiş dosya açılmaz.
- Geri yüklerken parola sorulur (Yedekleme ve kurulumdaki "Yedekten devam et"); boş bırakılırsa anahtarlar hariç yüklenir. Yalnızca bilinen anahtar adları yazılır (`backupStoreKeys`). Eşitleme (sync) anahtar taşımaz.
- Yedekleme ekranı: içeriğe bağlı olmayan eski görseller sayılır, "Galeriye ekle" ile görünür olur ve yedeğe girer.

## Sosyal medya kurulum ekranları sadeleştirildi (16 Aralık 2026)
- Facebook/Instagram: "Başlamadan önce" listesi; elle kurulumda "İlk kez kuruyorum" (7 adım) / "Daha önce kurdum" (3 adım: Gezgin anahtarı + App secret + Bağlan) seçimi. Meta uygulama kimliği kayıtlıysa "Daha önce kurdum" açık gelir. Adımlar madde madde, basılacak düğme adları kalın (`GuideBullets`, `Checklist` → `src/features/social/GuideStep.tsx`).
- Bağlıyken "Anahtarı yenile (süresi dolduysa)": bağlantıyı kaldırmadan yeni anahtar girilir.
- "Uygulama kapalıyken Instagram" kartı artık sunucu aktarımını anlatır (durum rozeti, son hata); GitHub yöntemi yalnızca telefonda, "Eski yöntem" altında.
- Web'de Kolay kurulum gizli, elle kurulum açık gelir. LinkedIn adımları da madde madde.

## Ana ekran uygulaması, web bildirimleri, sunucu yedekleri (16 Aralık 2026)
- **PWA:** `public/` (Expo SPA şablonu `index.html`, `manifest.webmanifest`, `sw.js`, `icons/`). Sunucu bu dosyaları oturumsuz sunar (`PUBLIC_FILES`, server/src/index.ts); giriş sayfasında da manifest var. iPhone: Safari > Paylaş > Ana Ekrana Ekle. Ana ekran uygulaması Safari'den ayrı açılır, ilk açılışta yeniden giriş ister. `sw.js` yalnızca bildirim işler, önbellek tutmaz.
- **Web Push:** `server/src/webpush.ts` (VAPID ES256 + RFC 8291 aes128gcm, yalnızca Web Crypto; `tests/webpush.test.ts` http_ece ile çözerek doğrular). VAPID anahtarı ilk kullanımda üretilir, `secrets.push_vapid` (MASTER_KEY ile şifreli; /api/secrets'ten okunamaz). Abonelikler `push_subs`; yalnızca Apple/Google/Mozilla/Microsoft push adreslerine gönderilir.
- **Bildirimler (cron, `server/src/push.ts`, hesaplar `reminders.ts`):** paylaşım saati (status 'ready', 20 dk pencere, bir kez), sorunlar (IG aktarımı/Facebook anahtarı hatası günde bir kez, yedek hatası), sabah 09:00 boş gün uyarısı (önümüzdeki 3 gün). Tercihler `meta.push_prefs`. Ekran: Ayarlar > Ana ekran ve bildirimler (`src/app/bildirimler.tsx`, yalnızca web). iPhone'da yalnızca ana ekrana eklenmiş uygulamada (iOS 16.4+).
- **Sunucu yedekleri (`server/src/backup.ts`):** haftalık otomatik (son 8), elle (son 5), geri yüklemeden önce (son 3); eşitleme anlık görüntüsünün kopyası (`backups`, `backup_chunks`). Geri yükleme yedeği yeni eşitleme sürümü yapar, cihazlar onu alır. Görseller artık hemen silinmez (`media_files.deleted_at`), 70 gün saklanır; geri yüklemede geri gelir. Ekran: Yedekleme > Sunucu yedekleri (`ServerBackups.tsx`, web ve web'e bağlı telefon).

## Durum ekranı, yardım ve hata kaydı (16 Aralık 2026)
Amaç: günlük kullanımda geliştiriciye ihtiyaç kalmasın.
- **Ayarlar > Yardım > Durum ve sorun giderme** (`src/app/durum.tsx`): sunucu zamanlayıcısı, eşitleme, Facebook anahtarı (süre/veri erişimi, sunucuda `debug_token` ile saatte bir), Instagram aktarımı, LinkedIn (60 gün), yapay zekâ anahtarı, önümüzdeki günlerin planı, bildirimler, yedek, depolama (5 GB), güvenlik (passkey sayısı, kurtarma kodu) ve son hatalar. Her sorunun yanında çözüm ekranına giden düğme; "Instagram aktarımını şimdi dene", "Uygulamayı yenile", "Durum raporunu kopyala" (anahtarlar `scrub` ile çıkarılır). Denetim mantığı `src/lib/health.ts` (`buildChecks`), veri toplama `src/features/health/healthService.ts`.
- Sunucu: `server/src/health.ts`, `GET /api/health`, `POST /api/log` (30/10 dk sınır), `DELETE /api/health/errors`; `client_errors` tablosu (migration 0006, 30 gün), `meta.cron_last`.
- **Hata kaydı** (`src/lib/errorLog.ts`): yakalanmayan hatalar ve eşitleme hataları sunucuya kısa kayıt olarak gider (anahtar benzeri değerler silinir, ağ hataları atlanır). Telefon web'e bağlı değilse kayıt gitmez. Bağlantı `SyncBridge`'de.
- **Anasayfa uyarısı** (`ConnectionAlert`): artık yalnızca Facebook değil, Durum'daki tüm "Sorun" seviyesindeki denetimleri gösterir (yarım saatte bir).
- **Yardım ve sık sorulanlar** (`src/app/yardim.tsx`, içerik `src/lib/helpTopics.ts`): aranabilir; her yanıtta çözüm ekranına düğme. Test, her konunun ve her denetimin gösterdiği ekranın gerçekten var olduğunu ve yasaklı ifadelerin geçmediğini doğrular (`tests/health.test.ts`).

## Kendi alan adı: agently.elibollarsigorta.net (17 Aralık 2026)
- Worker'a Cloudflare "Custom Domain" olarak bağlandı (`wrangler.jsonc` → `routes`, `custom_domain: true`); sertifika Cloudflare'de. Eski `agently.acente-b5bb8c.workers.dev` de çalışmaya devam eder.
- `PUBLIC_ORIGIN` = yeni adres (bildirim bağlantıları), `LEGACY_ORIGIN` = eski adres.
- Passkey'ler alan adına bağlıdır, taşınamaz. **Taşıma akışı:** eski adreste açılan her sayfa `/giris`'e gider; orada giriş yapınca (`/auth/move/create`) 2 dakikalık tek kullanımlık bağlantı üretilir ve kişi `yeni-adres/giris#tasi=…` adresine gönderilir (belirteç # kısmında, sunucu kayıtlarına düşmez). Yeni adreste `/auth/move/claim` belirteci tüketip 15 dakikalık "yalnızca passkey ekle" oturumu açar; kişi cihazını yeni adres için kaydeder. Claim yalnızca yeni adreste, belirteç tek kullanımlık, hız sınırlı, güvenlik kaydına yazılır.
- Telefon uygulaması (Bearer) eski adresle de çalışır; API istekleri yönlendirilmez.
- Yerel deneme: `wrangler dev` `routes` varken istek adresini canlı alan adına çevirir; bu yüzden yerelde `routes`'suz `wrangler.dev.jsonc` kullanılır (gitignore'da).

## Giriş güvenliği WEO paneliyle aynı seviyede (17 Aralık 2026)
Erdem'in isteği: WEO panelindeki giriş güvenliği Agently'ye de.
- **Cloudflare Access** (asıl adres `agently.elibollarsigorta.net` önünde, yalnızca izinli e-postaya gelen kod; WEO ile aynı takım `elibollar.cloudflareaccess.com`). Worker her istekte `Cf-Access-Jwt-Assertion` imzasını kendisi doğrular (`server/src/access.ts`, WEO'daki doğrulayıcının aynısı). `ACCESS_TEAM_DOMAIN` + `ACCESS_AUD` ikisi de doluysa zorunlu; Access uygulaması kurulmadan doldurulmaz (yoksa giriş kilitlenir).
- **Eski adres** (`…workers.dev`, Access yok): yalnızca telefon uygulaması (Bearer cihaz belirteci), eşleştirme kodu ve yeni adrese taşıma girişi. Tarayıcı oturumuyla veri, hesap ayarı ya da telefon eşleştirmesi yapılamaz (`LEGACY_ALLOWED`). Telefon eşleştirme ekranı telefona eski adresi gösterir.
- **Uyarılar** (`server/src/loginAlerts.ts`): yeni cihazdan giriş (tarayıcı/sistem türü, `known_devices`, IP tutulmaz), kurtarma kodu kullanımı, yeni passkey, telefon bağlanması, adres taşıma, bir saatte 5+ başarısız deneme (saatte en fazla bir uyarı) → anlık bildirim + e-posta. E-posta Email Routing `send_email` bağlamasıyla `agently@elibollarsigorta.net` → `teklif@elibollarsigorta.net` (WEO uyarılarıyla aynı kutu). `audit()` her olaydan sonra `securityEvent` çağırır.
- Manifest `crossorigin="use-credentials"` (Access arkasında çerezsiz istek engellenir).

## Web: bilgisayar düzeni (17 Aralık 2026)
- Geniş pencerede (web, ≥900 px) sekmeler solda menü (`tabBarPosition: 'left'`), içerik ortalanmış en fazla 760 px'lik sütunda (`Screen` → `CONTENT_MAX`). Telefonda değişiklik yok.
- Görsel boyutunu pencereden hesaplayan ekranlar artık `useLayout().width` kullanır (`src/components/layout.ts`); yoksa bilgisayarda görseller pencere genişliğinde açılıyordu.
- Web'de alt sayfalarda her zaman "Geri" düğmesi (`WebBack`): geçmiş yoksa Anasayfa'ya döner.

## Kullanıcı şablonu: düz zemin saydam yapılır (17 Aralık 2026)
- Sorun: "Genel" şablonu beyaz zeminli (saydam olmayan) bir PNG'ydi; şablon fotoğrafın üstünü tamamen kapatıyor, havuzda ve hazır içeriklerde fotoğraf görünmüyordu.
- `src/lib/templates/clearBackground.ts`: görsel saydam değilse ve kenarları tek renkse, tasarımın (logo/bant/yazı) çevresindeki dikdörtgenin dışını saydam yapar; tasarımın içindeki beyaz alanlar korunur. Zaten saydam ya da görseli neredeyse dolduran şablonlara dokunmaz.
- Şablon eklerken (`convertToPng`) otomatik uygulanır ve ekranda not gösterilir. Daha önce eklenmiş şablonlar `loadCustomTemplates` ilk çağrıldığında bir kez onarılır (`custom_templates_bg_checked` ayarı).
- `src/lib/png.ts`: PNG yazıcı (`encodePng`) ve `bytesToBase64` eklendi.
- `useLayout().width` artık sütunun gerçek dış genişliği (sekme dışı ekranlarda sol menü düşülmez); galeri kareleri sütunu tam doldurur.

## Web: Facebook bağlantısı ve yedek her tarayıcıda (17 Aralık 2026)
- Sorun: `social_meta` (bağlantı bilgisi) cihaza özel ayardı; web'de yalnızca bağlanılan tarayıcıda kalıyordu. Yeni adres (agently.elibollarsigorta.net) ya da ana ekran uygulaması ayrı depolama kullandığından "bağlı değil" görünüyor, sunucudaki Instagram aktarımına yeni anahtar hiç gitmiyordu (11 Aralık'ta süresi dolan eski anahtarla çalışmaya devam ediyordu).
- Web'de bağlantı bilgisi sunucuda da şifreli saklanır (`secret_meta_config`); yerelde yoksa oradan, o da yoksa sunucudaki Sayfa anahtarından (`me?fields=…`) yeniden kurulur.
- Bağlanınca aktarım ayarı hemen sunucuya gönderilir (`connectPage` → `syncAutomation`); sunucu yeni ayarı alınca eski "süresi doldu" önbelleğini siler.
- Web'de "İlk yedeği al" adımı sunucudaki yedekleri de sayar (`lastBackupAt`).

## 17 Aralık 2026 — Geriye dönük denetim düzeltmeleri
- Web'de animasyon: `modules/agently-video/index.web.ts` (canvas + MediaRecorder ile MP4, 1080×1920; sunucuya PUT). `package.json` main `index` (uzantısız) olmalı, yoksa web'de yerel modül paketlenir. Web'de parça birleştirme yok: `isConcatAvailable()` (videoGenService buna bakar).
- Anasayfa performans panelinde ilk 3 paylaşımın küçük resmi; "Geçmişte bu hafta" her açılışta kapalı.
- Hazır içerikler: paylaşılanlar listesi 10 ile sınırlı değil; Meta bağlıysa "Paylaş" otomatik paylaşım ekranını açar; web'de bildirim ayarı /bildirimler.
- Takvim: geçmiş paylaşımlar FB+IG tek satır (groupPastPosts).
- Gündem: Expo bildirim kartı web'de gizli.
- Reklam görselleri, animasyonlar ve üretilen videolar galeriye "üretildi" olarak kaydedilir.
- Akıllı sıralama kullanıcının ilk modelini her zaman ilk dener.
- Açık kalan: sunucunun Instagram'a aktardığı gönderilerde hikâye paylaşımı yok.
- 18 Aralık 2026: Access açıldı. Uygulama `agently` (id 68bef02c-…, AUD af8bb112…), WEO paneliyle aynı yeniden kullanılabilir kural ("Yalnizca izinli e-postalar") ve aynı giriş (Google, otomatik yönlendirme), oturum 24 saat. `serverFetch` `redirect: 'manual'`: Access oturumu bitince sayfa yenilenir. Giriş sırası: Google (Access) → passkey.

## 17 Aralık 2026 — Sunucu işleri: hikâye, LinkedIn, görsel üretimi
- **Hikâye (FB/IG):** Facebook'un kendi takviminden yayınladığı gönderilerin hikâyesini sunucu paylaşır (`server/src/stories.ts`, `automation.ts`). IG hikâyesi yalnızca gönderiyi sunucu Instagram'a aktardıysa. Kayıt: `automation_done` kind `fbstory`/`igstory`. Ayar `MirrorConfig.fbStory/igStory`; sunucu paylaşıyorsa uygulama kendi hikâye paylaşımını atlar (`serverSharesStories`).
- **LinkedIn:** Uygulama önümüzdeki 120 günün kuyruğunu şifreli gönderir (`automation_li`); sunucu zamanı gelince paylaşır. Çift paylaşıma karşı `/api/automation/linkedin/claim` (atomik). Dosyalar: `src/lib/social/linkedinQueue.ts`, `server/src/linkedin.ts`, `src/features/sync/linkedinQueue.ts`.
- **Görsel üretimi:** Uygulama üretim planını (model sırası, uygunluk kontrolcüleri, işler) sunucuya yollar (`src/lib/pool/serverPlan.ts`); sunucu her çalışmada bir işi üretir, `server_pool` tablosuna koyar; uygulama açılınca Havuz'a alır (`serverProduction.ts`). Uygunluk kontrolcüsü (görüntü modeli anahtarı) yoksa üretmez. Ücretsiz modeller önce, gerekirse ücretli (kullanıcı izni).

## 17 Aralık 2026 — iPhone web düzeltmeleri
- Tarih/saat alanı web'de çalışır: `src/components/DateField.web.tsx` (tarayıcının kendi seçicisi).
- Beyaz ekran: güncellemeden sonra açık kalan eski sürüm silinmiş sayfa parçasını istiyordu (`AsyncRequireError`). Web'de sayfa bölme kapatıldı (`app.json` expo-router `asyncRoutes.web: false`); yine de parça yüklenemezse sayfa bir kez yenilenir (`SyncBridge`).
- Taşma: viewport `maximum-scale=1` (iOS'ta yazı alanına dokununca yakınlaşıp kalmıyor), `#root` yatay taşmaz, `useLayout` web'de görünen genişliği kullanır, başlık satırı kırılır.
- Alt sekme çubuğu web'de 68px + güvenli alan; Geri düğmesi büyütüldü.

## 18 Aralık 2026 — Kullanıcı şablonları ve logo toparlama
- **Şablon toparlama** (`tidyTemplate`, `src/lib/templates/clearBackground.ts`): saydam zeminli şablonun çevresindeki boşluk ve kenardaki ince koyu çizgiler kırpılır, kirli beyazlar temizlenir. Tasarım alt/üst kenarda bir bantsa bant olarak kaydedilir (kare görseldeki bant artık dikey gönderide uzamaz; tam genişlikte, oranı korunarak çizilir). Bant yatayda kırpıldıysa yazılar kenara yapışmasın diye %3 pay. Yeni eklenen şablonlarda ekleme sırasında, eskilerde bir kez açılışta (`custom_templates_tidied`). Eski dosya silinmez (diğer cihaz eşitlenene kadar).
- Tam çerçeve şablon gönderiyle aynı oranda değilse uzatılmaz, sığdırılır.
- **Logo toparlama** (`polishLogo`, `src/lib/templates/logoPolish.ts`; `ensurePolishedLogo`): kirli beyazlar temizlenir, çerçeve dışındaki köşe beyazları saydam olur (çerçevesiz beyaz zeminli logoların zemini korunur), boşluk kırpılır. Yeni seçilen logoda hemen, mevcut logoda bir kez (`logo_polished`).
- Hazır şablonlarda logo %20 büyük çizilir (`LOGO_SCALE`, `PostCanvas.tsx`).
- **Güncelleme (18 Aralık):** Bant artık tam genişliğe yayılmaz; asıl boyutunda (`size`, gönderi genişliğine oranı) ve asıl yerinde (`align`: sol/orta/sağ) çizilir. Düşük çözünürlüklü bant 2 kat büyütülüp keskinleştirilir (`upscale2x`, `src/lib/templates/upscale.ts`). Şablon eklerken "Görünüm seçenekleri" sunulur (Asıl boyutu, Ortada, Kenardan boşluklu `inset`, Tam genişlik); birden fazla seçilirse her biri ayrı şablon olur. Şablonun ilk dosyası `source` alanında tutulur; toparlama sürümü `v` (2). Aynı görseli kullanan başka şablon varsa silmede dosya silinmez.

## 18 Aralık 2026 — Haftalık hikâyeler (yalnızca hikâye)
- Ayarlar › **Haftalık hikâyeler** (`src/app/haftalik-hikaye.tsx`): pazartesi "Mutlu haftalar", cuma "Hayırlı cumalar"; saat (varsayılan 07:00), Facebook / Instagram hikâyesi seçimi. Ayar `app_settings.weekly_stories` (`src/lib/weeklyStories.ts`).
- Gün kimlikleri `hikaye-pazartesi` / `hikaye-cuma` (`isStoryDay`); her hafta aynı kimlik, farklı tarih. 10'ar elle yazılmış sahne, tarih sahne seçimine katıldığı için haftadan haftaya değişir. Cuma `dini` kategorisinde (cami serbest).
- Havuz 4 ay (`STORY_DAYS` = 120) önceden hazırlar (`loadPoolOccurrences`); diğer günler 30 günde kalır. Metin yapay zekâyla yazılmaz (`ensureText` başlığı kaydeder). Kapatılan seri gizlenir, görseller silinmez.
- Onaylanan hikâye içeriği akışa gitmez: Facebook planlama (`doSyncFacebook`), Instagram/LinkedIn yakalama, LinkedIn kuyruğu ve tek dokunuş bildirimleri atlanır. Sunucu bağlıysa hatırlatma kurulmaz.
- Sunucu (`storyOnlyCandidates` / `storyOnlyTargets`, `server/src/stories.ts`; `postStory`, `server/src/automation.ts`): 5 dakikalık işte saati son 6 saatte gelmiş onaylı hikâyeleri `photo_stories` ve Instagram `STORIES` ile paylaşır; `automation_done` ref `so|postId|zaman`. Sonuç `GET /api/automation/stories` → uygulama `applyStoryResults` ile "paylaşıldı" işaretler.
- Paylaşıma Hazır ekranında hikâye içerikleri ayrı görünür (9:16 önizleme, saat, elle hikâye paylaşımı); Havuz'da metin kartı yerine "Yalnızca hikâye" bilgisi.

## 18 Aralık 2026 — Animasyon / video düzeltmeleri
- **iPhone'da beyaz video**: medya adresi bayt aralığı (Range, 206) desteklemiyordu; Safari videoyu oynatmıyordu. `parseRange` (`server/src/range.ts`) + `mediaRoute` yalnızca gereken parçaları akıtır, `Accept-Ranges: bytes`.
- Web'de video küçük resmi: video önce indirilip yerel adresten okunur, süre bilinmezse 1. saniye, zaman aşımları var (`makeVideoThumb`, `media.web.ts`). Önceden küçük resim hiç oluşmuyordu.
- **Animasyon açılış/kapanış**: `animationPlan(..., { cards: true })` (web): 1,6 sn logolu açılış kartı, görsel + başlık, 3 sn kapanış kartı (acente, telefon, web adresi; anma/dini/milli günde "bize ulaşın" yok). Kart marka renginde (`cardColor`), logo beyaz kutuda (`cardLogo`); `modules/agently-video/index.web.ts` `drawCard`. iPhone uygulamasında (Swift) yeni sürüme kadar eski plan.
- **Video üret** düğmeleri (Üret kartı, Havuz) otomatik modu açar (`auto=1`): senaryo yazılır, ücretsiz yolla video üretilir ve bitince kendiliğinden Havuz'daki güne eklenir. Ücretli modeller yine yalnızca sorularak.

## Ürün görselleri teminata bağlı (18 Aralık 2026)
- Sorun: "Nedir?", "Kimler için?", "Bilmeniz gerekenler" günlerinde genel yaşam sahneleri (parkta koşan adam, balkonda çay, sıra evler) teminat sahneleriyle karışık kullanılıyordu; görseller teminattan kopuyordu.
- `visualFor` (src/lib/products.ts): en az 3 teminat sahnesi olan üründe bu konular ana sahne + teminat sahnelerini kullanır; "Hasar anında" kendi hasar sahnesi yoksa yalnızca teminat sahneleri. Genel liste yalnızca teminat sahnesi az olan ürünlerde (hayat, BES) devreye girer.
- `compose` (prompts.ts): hasar dışı ürün sahnelerine "riski ya da teminatı ilk bakışta anlatan, etkileyici ana kare" yönergesi.
- Uygunluk denetimi (relevance.ts): ürün paylaşımında sigortalı konuyu/riski göstermeyen genel yaşam fotoğrafı "unrelated" sayılır.
- DB v31: kapsam/hasar dışındaki ürün günlerinin seçilmemiş görselleri silindi, gün yeniden üretime açıldı.
- Görsel istemleri ekranı açıklamaları buna göre güncellendi.

## Performans küçük resimleri: sunucudan yedek (18 Aralık 2026)
- `MediaThumb`: dosya telefonda yoksa (web'de üretilmiş) eşitleme sunucusundan (`/api/media/<ad>`, oturum anahtarıyla) gösterilir; o da yoksa simge. `src/lib/remoteMedia.ts`, hedef `syncService.getTarget` ile ayarlanır.

## iPhone web: Havuz'da animasyon boş görünüyordu (18 Aralık 2026)
- Dosya sağlamdı (açılış/görsel/kapanış). Sebep: iPhone Safari "playsinline" ve "muted" öğede baştan yoksa videoyu sayfa içinde göstermiyor; expo-video bunları sonradan ayarlıyor.
- `LoopingVideo.web.tsx`: düz <video autoplay muted loop playsinline>. Hazır ve Galeri oynatıcılarına `playsInline`.
- `makeVideoThumb` (web): muted/playsinline öznitelikleri, load() ve sessiz oynat-durdur (iPhone'da küçük resim çıkmıyordu).
- `MediaThumb` (web): küçük resmi olmayan videoda videonun ilk karesi gösterilir.

## Video üret: tek dokunuş + 3D sahneli Reels (18 Aralık 2026)
- "Video üret" artık Video hazırla (senaryo) ekranına gitmez: `src/features/video/quickVideo.ts` bulunduğu ekranda, durum yazısıyla üretir ve Havuz'a alternatif ekler. Sıra: ürünün 3D sahnesi (web) → senaryo + ücretsiz video modeli (Zhipu) → senaryo + ücretsiz görsellerden video. Ücretli modeller yalnızca "Ayrıntılı video" (Video hazırla) ekranında, ücret sorularak.
- Kullanıldığı yerler: Havuz gün ekranı, Üret kartı (Sözlük, Önemli günler, kampanyalar, ürünler), Gündem "Reels hazırla".
- 3D sahneler WEO'nun gerçekçi `gercek-*` sahneleri (WEO origin/main; WEO'ya dokunulmadı): `src/lib/scenes3d/` — `core.ts`, `sinema/` (WEO'dan kit, real, loading, sehir, kent… + bizim `run.ts`), 12 sahne `scenes/gercek-*.ts`, Türkçe durak yazıları `catalog.json` (WEO experiences gercek-*; BES'teki "garanti edilmez" cümlesi değiştirildi). `run.ts` kaydırma yerine zaman çizelgesiyle istasyon verir ve modellerin yüklenmesini (`allLoaded` + `prepare`) bekler; `kit.createWorld` `small`/`video` seçenekleri aldı.
- Modeller ve dokular (glb/webp, ~24 MB) `assets3d/gercek-*/m/` klasöründe; sunucuda D1 `assets3d`/`assets3d_chunks` tablolarında (migration 0009), `/deneyim/<sahne>/m/<dosya>` adresinden oturumla sunulur (`server/src/static.ts serveAsset3d`). Yükleme: `server/scripts/assets3d.mjs` (deploy.sh içinde; yalnızca değişen dosyalar).
- Lisans: modeller Sketchfab CC BY 4.0 + Poly Haven CC0 (`assets3d/LICENSES-WEO.txt`, her sahnede `kaynak.json`). CC BY yazarları `catalog.json` `credits` alanında; videonun kapanış kartının altında küçük "3D modeller: … (Sketchfab, CC BY 4.0)" satırı çıkar (`creditLine`, `VideoSlide.footnote`). Bu satır kaldırılmamalı.
- Seslendirme (18 Aralık 2026): Havuz'da 3D video düğmesinin altında "Kadın sesi / Erkek sesi / Sessiz" seçimi (ayar `video_voice`, varsayılan kadın). Metin `src/lib/voiceover.ts narrationTexts`: ürünün açılış cümlesi (`catalog.json intro`), her teminatın başlığı + açıklaması, kapanış cümlesi, "Detaylı bilgi için <acente> ile iletişime geçebilirsiniz." Tek istekte Gemini TTS (`src/features/video/tts.ts`: Interactions API `gemini-3.8-flash-tts` → `-lite` → eski `gemini-2.5-flash-preview-tts`; sesler Kore/Charon; ücretsiz katman, kayıtlı Gemini anahtarı), bölümler arasında `<long pause>`. Ses sessizliklerden bölümlere ayrılır (`splitSegments`), her durak cümlesi bitene kadar bekler (`planVoiced`, `timelineAt(t, n, holds)`), ses izi videoya AAC (yoksa Opus) olarak eklenir. Seslendirme olmazsa video sessiz hazırlanır ve nedeni uyarıyla söylenir; Opus yazıldıysa Instagram uyarısı verilir (Linux Chrome AAC yazamıyor).
- Kodlama: web'de WebCodecs `VideoEncoder` + `mp4-muxer` ile kare kare (gerçek zamandan bağımsız, takılma yok, 5 Mbps); yoksa eski MediaRecorder gerçek zamanlı kayıt.
- Ürün eşlemesi: kasko, trafik, imm, konut, dask, tss (WEO saglik), oss (ozel-saglik), seyahat, isyeri, ferdi-kaza, evcil, bes. Hayat ve diğerlerinde 3D yok.
- Video: logolu açılış (1,6 sn) → kamera durakları dolaşır, her durakta teminat başlığı + açıklama (MOVE 1,3 / HOLD 2,8 sn) → kapanış cümlesi → iletişim kartı; ~23–27 sn, 1080×1920. `renderSlideshow` (web) `live` slaytı destekler. Küçük resim ilk duraktan.
- Yalnızca web (`video3d.web.ts`); uygulamada `video3d.ts` kapalı. three@0.187 eklendi; sahneler ayrı parçalar hâlinde yalnızca üretimde yüklenir.
- Test: Kasko gercek sahnesi yerelde baştan sona üretildi (24 sn, 30 fps; taksi çarpışması, yanan araç, hırsızlık, sel, kapanış). Yazılımsal GPU'da 7,5 dk sürdü; gerçek GPU'lu cihazda çok daha kısa.

## Galeri: toplu 3D videolar ve "Ses ekle" (18 Aralık 2026)
- Genel 3D sahneler de eklendi (WEO gercek-ada, gercek-gun, gercek-sehir): `catalog.json` anahtarları `genel-ada`, `genel-gun`, `genel-sehir` (`GENERAL_3D_SCENES`, `generalScene`); ürünlere bağlı değil (`scene3dFor` bunları döndürmez). Dosyaları `assets3d/gercek-{ada,gun,sehir}`.
- Sunucudan Galeri'ye gönderme: `server/scripts/gallery-upload.mjs liste.json` dosyaları D1'e 40 KB parçalarla yükler (`media_files.chunk_size`, migration 0010) ve `gallery_inbox` tablosuna yazar. Web'de Galeri açılınca `importGalleryInbox` (src/features/gallery/inbox.web.ts) bunları bir kez (ref ile) ekler ve dosyayı 1 MB parçalarla yeniden yazar. Telefona eşitlemeyle gelir.
- Galeri'deki her videoda (web) "Ses ekle" kartı (kadın/erkek sesi): `src/features/video/addVoice.web.ts`. 3D videolar (`prompt` = "3d:<anahtar>") seslendirmeyle yeniden çizilir (`render3d`); diğer videolarda konuya ve süreye göre kısa metin yazılır (metin modeli; olmazsa hazır kalıp, yasaklı ifade kontrolü), Gemini TTS ile okunur ve video kare kare yeniden kodlanıp ses eklenir (`dubVideo`). Sesli hâli yeni galeri kaydı olur; asıl video kalır.
- Toplu üretilen 15 video (12 ürün + 3 genel) sessiz yüklendi; sesi Galeri'den eklenir.

## 18 Aralık 2026 — Tüm programın gözden geçirilmesi
- Altı bölümde satır satır inceleme + 51 ekranın iPhone görünümünde gezilmesi. ~55 düzeltme.
- Sunucu: eşitleme yüklemesi geçici sürümle yazılıp tek seferde işlenir (aynı anda iki cihaz yüklerse veri silinmesi önlendi, `commitSnapshot`); Instagram aktarımına kilit (çift paylaşım önlendi); proxy adres denetimi sondaki noktayla aşılamaz; bozuk adlarda 500 yerine 400.
- Yedekten geri yükleme cihazın eşitleme bilgilerini ezmez (aksi hâlde sonraki eşitleme geri yüklemeyi sessizce geri alıyordu).
- Hikâye günleri (pazartesi/cuma) hiçbir yoldan akışa (FB/IG/LinkedIn) gönderilemez; sunucu hikâye paylaşıyorsa uygulama Facebook hikâyesini ikinci kez paylaşmaz.
- Geri düğmeleri `src/lib/goBack.ts`: geçmiş yoksa ana sayfaya döner (web'de bağlantıyla açılan sayfalar).
- Hata/yükleme durumları: Durum, Dışarıdan görsel, Geçmiş, Galeri, Hazır paylaşım, Gündem, Video modelleri artık sonsuza kadar beklemiyor; hatayı gösteriyor.
- Yapay zekâ: Gemini 2.5 Flash düşünme kapalı (boş yanıt sorunu), Groq gpt-oss düşük akıl yürütme; ücretsiz video başarısızsa slayt videosuna düşer; video sorgusunda kısa ağ hatası işi bozmaz.
- İçerik doğruluğu: kasko rayiç bedel ifadesi, hekim sorumluluk zorunlu, özel şartlar tanımı, İMM/hukuksal koruma kaynakları; gündem/haber eşleşmelerinde Türkçe kelime sınırı (zaman≠zam, kiraz≠kira, karşı≠kar).
- Yardım metinleri güncel düğme adları ve giriş akışıyla eşlendi.
- DİKKAT: Ücretsiz planda D1 veri tabanı başına sınır 500 MB (5 GB değil). 18 Aralık'ta 15 adet 3D videonun (≈180 MB) galeri kutusuna yüklenmesiyle 610 MB'a çıktı, yazma durdu (~1,5 saat cron da yazamadı). Kutudaki videolar silindi (dosyalar scratchpad'de), 414 MB'a indi. Durum ekranı artık gerçek veri tabanı boyutunu (`meta.size_after`) 500 MB'a göre gösterir. Kalıcı çözüm: ikinci ücretsiz D1 (agently-media) kuruldu; yeni görseller oraya yazılır, eskiler ayrı zamanlayıcıyla taşınır.

## 19 Aralık 2026 — İkinci veri tabanı (görsel deposu)
- Kullanıcı ücretsiz ikinci D1'i seçti: `agently-media` (bağlama `MEDIA2`, `server/migrations-media/`). Yalnızca `media_chunks` tutar; dosya bilgisi ana veri tabanında `media_files.shard` (0 = ana, 1 = agently-media).
- Yeni yüklemeler hep shard 1'e (`writeShard`); okuma/silme `chunkDb(env, shard)` ile. Cron her 5 dakikada ~12 MB eski dosyayı ana veri tabanından taşır (`moveMediaCron`: önce kopya, sonra shard güncelle, en son eskiyi sil).
- Durum ekranı iki veri tabanını ayrı gösterir; sınır her biri için 500 MB (en dolusu esas alınır). Dolarsa üçüncü veri tabanı aynı yolla eklenebilir (hesap başına toplam 5 GB, 10 veri tabanı).
- `gallery-upload.mjs` parçaları agently-media'ya, bilgiyi ana veri tabanına yazar. deploy.sh her iki veri tabanının göçlerini uygular.

## Paylaşım kanalları (FB/IG gönderi + hikâye kutucukları)

- Her içerik için 4 kutucuk: Facebook Gönderi / Hikâye, Instagram Gönderi / Hikâye. Varsayılan hepsi işaretli. Havuz'da "Nerede paylaşılsın?" (onaydan önce) ve Paylaşıma Hazır'da (paylaşılmamış içerik) görünür. Videoda hikâye kutuları yok. Haftalık hikâye günlerinde gösterilmez (o günlerin ayarı Ayarlar › Haftalık hikâyeler).
- Saklama: `posts.channels` (v32). NULL = hepsi açık; aksi halde "fb,fbs,ig,igs" alt kümesi. Kod: `src/lib/social/channels.ts`, arayüz `src/features/social/ChannelPicker.tsx`.
- Facebook gönderisi açık: eskisi gibi Facebook'ta planlanır; sunucu Instagram'a aktarır (Instagram gönderisi kapalıysa aktarmaz, `igFeedOffFbIds`), hikâyeleri kutucuklara göre paylaşır (`storyCandidates` fbStory/igStory).
- Facebook gönderisi kapalı: Facebook'ta planlanmaz (varsa planlı gönderi silinir). Sunucu planlanan saatte Instagram gönderisini (`postFeed`, karusel dâhil, metin + iletişim satırı, yasaklı ifade varsa yapmaz) ve işaretli hikâyeleri doğrudan paylaşır (`storyOnlyCandidates`). Sonuç `/api/automation/stories` ile uygulamaya döner (kind 'igfeed').
- Uygulamadan "Paylaş": yalnızca işaretli gönderiler; gönderisi kapalı kanalın hikâyesi `shareStoriesDirect` ile.
- Gerçek Meta hesabıyla denenmedi; birim testleri `tests/channels.test.ts`.

## Sigorta Sözlüğü turları (Aralık 2026)

- Kullanıcı isteği: terimler bitince seri baştan başlasın; başlamadan önce atlananlar (silinen, paylaşılmayan, çıkarılan) kontrol edilip uyarılsın, istenirse eklensin.
- `glossary_round` ayarı: `{start, order, n}`. Turdaki "kullanılmış" terimler yalnızca `start`tan sonraki atamalardır (`usedInRound`); sıra `roundOrder` (başa alınanlar + liste sırası). İlk tur `start: ''` (eski davranışla aynı).
- Terimler bitince (`glossaryOccurrences`): `missedTerms` bu turda tarihi geçmiş ama paylaşılmamış terimleri ("Paylaşılmadı" / "Onaylanmıştı ama paylaşılmadı") ve paylaşılmamış çıkarılmış terimleri ("Seriden çıkarmıştınız") bulur. Hiç yoksa yeni tur kendiliğinden başlar. Varsa `glossary_review` yazılır, yeni sözlük günü planlanmaz; telefonda hemen bildirim, web'de sunucu bildirimi (09-21 arası, bir kez; `push_glossary`), Anasayfa'da sarı kart, Sözlük ekranında kontrol listesi (paylaşılmayanlar seçili, çıkarılanlar seçili değil). "Yeni turu başlat": seçilenler yeni turun başına alınır (çıkarılmışsa seriye döner), sonra seri baştan.
- Sözlük listesindeki tarih ve "Onaylandı" etiketleri yalnızca geçerli turu gösterir; başlıkta "2. tur" yazar.

## 2029 dini günler

- Diyanet 2029 takvimini henüz yayımlamadı. Tarihler Ümmü'l-Kura hesabıyla (hijridate) bulundu; bu hesap listedeki 2027 ve 2028 Diyanet tarihlerinin hepsiyle birebir tuttu. 2029 kayıtları `estimated: true` (uygulamada "tahmini" yazar): Ramazan 16 Oca, Kadir 10 Şub, Ramazan Bayramı 14-16 Şub, Kurban Bayramı 24-27 Nis, Hicri yılbaşı 14 May, Aşure 23 May, Mevlid 23 Tem, Regaip 8 Kas, Miraç 2 Ara, Berat 20 Ara. Diyanet takvimi çıkınca kontrol edilmeli.

## Ücretli video aylık TL sınırı (19.12.2026)

- `VideoModelPrefs.monthlyBudgetTry` (varsayılan 250 TL, Video modelleri ekranından değiştirilir; boş = sınır yok). Adet sınırı (`monthlyMax`) aynen duruyor.
- `videoBudgetCheck(usageUsd, estimateUsd, rate, budgetTry)`: bu ayki harcama + bu videonun tahmini ücreti (USD, güncel TCMB kuruyla TL) sınırı aşarsa video başlatılmaz. Kur alınamazsa güvenli tarafta kalınır (ücretli video üretilmez). Denetim hem onay penceresinde (video.tsx; kalan tutarı da gösterir) hem `generateModelVideo` içinde.

## Havuz: masaüstünde alternatif seçimi (19.12.2026)

- Sorun: web'de fare/dokunmatik yüzeyle kaydırınca `onMomentumScrollEnd` gelmediği için seçili alternatif değişmiyordu; ekranda başka görsel dururken "Bunu seç ve onayla" eskisini onaylayabiliyordu.
- Düzeltme: `onScroll` ile ortadaki görsel seçilir; noktalar tıklanabilir; iki yanda "Önceki/Sonraki alternatif" okları.

## Seçilmeyen alternatifler Galeri'de (19.12.2026)

- Onaylarken seçilmeyen alternatifler silinmeden önce `saveToGallery(ref: pool:<id>)` ile Galeri'de saklanır (üretimde kopyası alınmışsa yeniden eklenmez). Galeri'den gelenler (`source: 'gallery'`) atlanır.
