# Instagram aktarımı (uygulama kapalıyken Instagram paylaşımı)

Instagram'ın bağlantı arayüzü planlı paylaşımı desteklemez; Facebook ise gönderiyi kendi sunucusunda bekletip saati gelince yayınlar. Bu görev aradaki boşluğu doldurur:

- GitHub Actions üzerinde **10 dakikada bir** çalışır (`.github/workflows/instagram.yml`, `scripts/instagram-aktar.mjs`). Depo herkese açık olduğu için ücretsizdir.
- Facebook Sayfasının son gönderilerine bakar. **Agently'nin yayınladığı** (Meta uygulama kimliği eşleşen), görselli, 8 dakika ile 24 saat arasında önce yayınlanmış gönderileri aynı görsel(ler) ve metinle Instagram'da yayınlar (karusel dâhil, en fazla 10 görsel).
- Instagram'da son 2 günde aynı metinle paylaşılmış gönderi varsa (uygulama açıkken kendisi paylaşmışsa) **yeniden paylaşmaz**. Aktarılan gönderiler 7 gün hatırlanır.
- Videolar ve hikâyeler aktarılmaz. Uygulamada "Facebook'ta kendiliğinden yayınla" açık olmalıdır.
- Uygulama açıldığında Hazır ekranı Instagram'a bakar; aktarım paylaştıysa Paylaşım sonucu kartında "Paylaşıldı" ve saati görünür. Uygulama da aynı gönderiyi ikinci kez paylaşmaz.
- Müşteri bilgisi kullanılmaz; yalnızca Sayfada zaten yayınlanmış gönderinin görseli ve metni okunur. Anahtar günlüğe yazılmaz.

## Kurulum (bir kez)

1. Uygulamada **Ayarlar > Sosyal medya hesapları > Instagram > Aktarım anahtarını kopyala**.
2. GitHub'da depoda **Settings > Secrets and variables > Actions > New repository secret**.
3. Ad: `INSTAGRAM_AKTARIM`, değer: kopyalanan metin. **Add secret**.
4. **Actions > Instagram aktarımı > Run workflow** ile bir kez deneyin; günlükte "… Facebook gönderisi okundu, … aktarım adayı" satırı görünmeli.

Facebook bağlantısını yeniden kurarsanız (anahtar değişirse) 1–3. adımları tekrarlayın. Durdurmak için gizli değeri silin ya da Actions'ta görevi devre dışı bırakın.

## Bilinen sınırlar

- GitHub zamanlanmış görevleri yoğunlukta 10–20 dakika gecikebilir; Instagram paylaşımı Facebook'tan birkaç dakika ile yarım saat sonra çıkar.
- Uygulama kimliği bulunamazsa Sayfadaki tüm görselli gönderiler aktarılabilir (günlükte uyarı yazar).
