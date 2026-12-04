# Agently – Proje Notları

Sunucusuz, yalnızca iPhone'da çalışan sosyal medya içerik uygulaması.
React Native + Expo (SDK 58) + TypeScript, veri tabanı telefonda SQLite.

## Durum

| Adım | Konu | Durum |
|---|---|---|
| 1 | Proje iskeleti, profil, kurulum sihirbazı | Tamamlandı, telefonda deneme bekliyor |
| 2 | Önemli gün takvimi, Yaklaşan Paylaşımlar | Başlamadı |
| 3 | Yapay zekâ model yöneticisi | Başlamadı |
| 4–11 | Planın Geliştirme Sırası bölümüne göre | Başlamadı |

Onaylı ekran taslakları (Ana ekran, İçerik Havuzu, Paylaşıma Hazır):
https://claude.ai/artifact/42Nmsv3s6WTFfVAxJ4hvyA

## Klasör yapısı

- `src/app/` – Ekranlar (Expo Router). `(tabs)/` alt menüdeki 5 sekme: Takvim, Havuz, Hazır, Stüdyo, Ayarlar.
  `setup.tsx` kurulum sihirbazı, `ayarlar/[section].tsx` profil bölümlerinin Ayarlar'daki hâli, `album/[id].tsx` albüm detayı.
- `src/theme/tokens.ts` – **Tek tema dosyası**: renk (açık/koyu), yazı, boşluk, köşe. Ekranlarda sabit renk/boyut yazılmaz.
- `src/components/` – Ortak bileşenler (AppText, Button, Card, TextField, Screen, ListRow, EmptyState, Icon …).
- `src/features/profile/` – Profil bölümleri. Her bölüm hem sihirbazda hem Ayarlar'da aynı formla açılır (`sections.tsx`).
- `src/features/setup/` – Sihirbaz ve kurulum durumu.
- `src/db/` – SQLite şeması (`migrations.ts`, sürüm `PRAGMA user_version`) ve sorgular (`repositories.ts`).
- `src/lib/media.ts` – Seçilen görseller uygulamanın belge klasörüne kopyalanır; veri tabanında yalnızca dosya adı tutulur.
- `src/lib/secrets.ts` – Yapay zekâ anahtarları iPhone Keychain'de (expo-secure-store), veri tabanında değil.
- `src/config/aiProviders.json` – Sağlayıcı listesi; kod değişmeden güncellenebilir.

## Kurallar

- Müşteri kişisel verisi hiçbir tabloda, dosyada veya istekte yer almaz.
- Paylaşım metinlerinde "en ucuz", "kesin ödeme", "garanti" gibi ifadeler kullanılmaz.
- Arayüz dili Türkçe.
- Her adım tek tek yapılır; Erdem telefonda onaylamadan sonraki adıma geçilmez.

## Sihirbaz

Sıra: Profil (Acente bilgileri → Şubeler → Sosyal medya → Kurumsal kimlik → Albümler) → Yapay zekâ → Şablonlar → Intro → Kaynaklar.
Şablonlar, Intro ve Kaynaklar şimdilik "hazırlanıyor" ekranı; ilgili geliştirme adımında doldurulacak.
Kalınan adım kaydedilir. Zorunlu alanlar: acente unvanı ve telefon.
Geliştirme sürümünde Ayarlar > Geliştirme > "Kurulum sihirbazını yeniden başlat" ile sihirbaz tekrar denenebilir.

## Çalıştırma

```bash
npm install
npx expo start
```
Telefondaki Expo Go uygulamasıyla terminaldeki QR kodu okutun (bilgisayar ve telefon aynı Wi-Fi'da olmalı).

Kontroller: `npm run typecheck`

## Bilinen notlar

- Paketler `npx expo install` yerine Expo'nun SDK 58 uyumlu sürüm listesiyle (`expo/bundledNativeModules.json`) kuruldu.
