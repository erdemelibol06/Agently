# Sabah notları (gece yapılanlar)

Erdem uyurken 5–11. adımlar sırayla yapıldı. Her adım ayrı commit ve ayrı dal (`claude/adim-N-...`) olarak GitHub'a gönderildi; `main` en son hâli içerir. Aşağıda **kendi başıma verdiğim kararlar** var; beğenmediğiniz olursa söyleyin, değiştiririm.

## Deneme
```
git pull
npm install
npx expo start
```
Yeni paketler eklendi (şablon görseli kaydetme, bildirim, paylaşım, video, Fotoğraflar'a kaydetme), bu yüzden `npm install` gerekli.

## Önerilen deneme sırası
1. **Ayarlar > Şablonlar**: varsayılan şablonu seçin, logo/telefon/web görünüyor mu bakın.
2. **Ayarlar > Hashtagler**: yerel etiketlerinizi (ilçe, şehir) yazın.
3. **Havuz**: üretimi başlatın; bir gün için 3 alternatif + metin gelince şablon değiştirin, **Düzenle** ile metne bakın, **Bunu seç ve onayla**.
4. **Hazır**: içerik görünmeli. Detayına girip saati 2–3 dakika sonraya alın, uygulamayı kapatın; bildirim gelip dokununca detay açılmalı. **Paylaş** → Instagram → açıklamaya Yapıştır.
5. **Takvim**: önümüzdeki Çarşamba Sigorta Sözlüğü terimi görünmeli (Muafiyet).
6. **Ayarlar > Kaynak güncelleme**: **İlk taramayı başlat**; her kaynakta belge sayısı çıkıyor mu? (0 ya da "Ulaşılamadı" görürseniz söyleyin.)
7. **Stüdyo > Intro**: **3 intro üret**, birini ana yapın. **Videoya intro ekle** ile bir video seçip önizleyin, introyu Fotoğraflar'a kaydedin.

## Sizden yanıt beklediğim konular
- **"+" ile ayarlar düğmesinin üst üste gelmesi:** Bu düğmenin Expo Go'nun kendi geliştirici düğmesi olduğunu düşünüyorum (TestFlight sürümünde görünmez). Değilse bir ekran görüntüsü atın, hemen düzelteyim.
- Sözlük açıklamaları ve kaynak adresleri canlı siteden doğrulanamadı (7. ve 8. adım notları).
- TestFlight için Apple Developer hesabı gerekiyor; açtığınızda `TESTFLIGHT.md`'deki adımları birlikte yapabiliriz.

## 5. adım — Şablonlar
- 4 şablon yaptım: **Alt bant** (taslaktaki gibi), **Alt kart**, **Çerçeve**, **Sade**. Varsayılan: Alt bant.
- Görselin üstünde: başlık (gün adı) + kısa tebrik ("Kutlu olsun", anma günlerinde "Saygıyla anıyoruz"), logo, telefon, web adresi. Hangilerinin görüneceği Ayarlar > Şablonlar'dan seçilir.
- Farkındalık günlerinde (Dünya Kanser Günü, Deprem Haftası, Trafik Haftası, Kış lastiği…) "kutlu olsun" yazmıyor, yalnızca başlık var.
- Havuz'da her görselin altında şablon seçici var; görsel bazında değiştirilebilir.
- Yalnızca 4:5 gönderi biçimi var. Hikâye (9:16) isterseniz eklerim.

## 6. adım — Metin, hashtag, onay
- Metin gün başına tek (üç alternatif aynı metni kullanıyor). Taslakta metin her alternatifin altında göründüğü için böyle yorumladım.
- Anma, milli ve dini günlerde metinde satış/ürün ifadesi yasak; hashtag'lerde de Kasko, DASK gibi ürün etiketleri çıkmıyor.
- Hashtag'ler kural tabanlı (yapay zekâ kullanmıyor): güne özel → konuya göre ürün → sabit → acente adı → yerel. **Ayarlar > Hashtagler**'e yerel etiketlerinizi (Ankara, Sincan, Etimesgut, Yenikent…) yazmanız gerekiyor; varsayılan boş.
- "Bunu seç ve onayla" şablonlu görseli 1080×1350 kaydedip Hazır'a taşıyor. Varsayılan paylaşım saati: özel günün ilk günü **10.00** (saat geçtiyse 15 dakika sonrası). Hazır bölümünden değiştirilebilir.
- Onaylanınca günün diğer alternatifleri siliniyor.

## 7. adım — Sigorta Sözlüğü
- **Önemli:** Çalıştığım ortamdan TSB ve SEDDK sitelerine erişim engelli olduğu için genel şartları canlı tarayamadım. 72 terimlik sözlüğü genel şartlardaki standart tanımlara dayanarak hazırladım; her terimde hangi genel şarttan geldiği yazıyor. Plan gereği hiçbir terim sizin Havuz'daki onayınız olmadan paylaşılmıyor. Lütfen ilk terimleri onaylarken açıklamaları kendi bilginizle kontrol edin; düzeltme gerekirse Havuz'daki **Düzenle** ile değiştirebilirsiniz ya da bana söyleyin, listeyi düzeltirim. Tüm liste: Ayarlar > Sigorta Sözlüğü > Tüm terimler.
- Seri sırası planınızdaki gibi: Muafiyet, Teminat, Tenzili muafiyet, Koasürans, sonra diğerleri.
- Varsayılan: **her Çarşamba** bir terim (taslakta 9 Aralık Çarşamba vardı). Gün ve sıklık (her hafta / iki haftada bir) ayarlardan değişir.
- Sözlük metni yapay zekâya yazdırılmıyor; doğrudan listedeki açıklama + kaynak + acente imzası kullanılıyor (plan: "uygulama kendi yorumunu katmaz").

## 8. adım — Kaynak güncelleme
- Ayarlar > Kaynak güncelleme: "İlk taramayı başlat" / "Kaynakları güncelle". TSB genel şartları ile SEDDK yönetmelik, genelge, tebliğ ve duyuru sayfaları **telefondan** taranıyor; bulunan belgeler listeleniyor, yeni çıkanlar "Yeni" etiketiyle görünüyor, dokununca belge açılıyor.
- Her ayın 1'i saat 12.00'de "Kaynakları güncelle" bildirimi geliyor (ayar ekranından kapatılabilir). Bildirime dokununca bu ekran açılıyor. Kurulumdan sonra uygulama ilk açılışta bildirim izni istiyor.
- **Önemli:** Çalıştığım ortamdan bu sitelere erişemediğim için sayfa adreslerini ve yapılarını doğrulayamadım. Tarama belirli bir sayfa tasarımına bağlı değil (tüm bağlantıları okuyup anahtar kelimeyle süzüyor; adres açılmazsa ana sayfada bağlantıyı arıyor). Yine de bir kaynakta "Ulaşılamadı" ya da "0 belge" görürseniz söyleyin; adresler tek bir dosyada (`src/config/kaynaklar.json`) duruyor, hemen düzeltirim.
- Bulunan belgeler şimdilik yalnızca listeleniyor; metin yazımında yapay zekâya **verilmiyor**. Yalnızca başlıkları olan belgelerden yapay zekâya bilgi aktarmak yanlış bilgi riskini artırır diye bilerek böyle bıraktım. İsterseniz sonra, belge içeriği okunabildiğinde eklenebilir.

## 9. adım — Paylaşıma Hazır ve bildirim
- Hazır sekmesi taslaktaki gibi: en yakın içerik büyük kartta (Kopyala / Paylaş), altında "Sonra" ve "Paylaşılanlar" (son 10).
- Instagram/Facebook'a uygulama doğrudan paylaşamaz (sunucusuz ve resmi API hesabı gerektirir). Bu yüzden **Paylaş** metni panoya kopyalayıp iOS paylaşım menüsünü görselle açıyor; Instagram'ı seçip açıklamaya **Yapıştır** demeniz yeterli.
- Paylaşım menüsü kapanınca "Paylaştınız mı?" sorusu çıkıyor; Evet derseniz içerik "Paylaşıldı"ya geçiyor ve bildirimi iptal ediliyor.
- Paylaşım saatinde yerel bildirim geliyor; dokununca içeriğin detayı açılıyor. Detayda saat değiştirilebiliyor, metin düzenlenebiliyor, silinebiliyor (silinen gün Havuz'da yeniden üretilir).
- Bildirim izni kapalıysa Hazır sekmesinde uyarı ve Ayarlar düğmesi çıkıyor.

## 10. adım — Intro
- **Ücretsiz yapay zekâ ile video üretmek mümkün değil** (ücretsiz video modeli yok, ücretli model kullanmama kararınız var). Bu yüzden "intro" şöyle yapıldı: yapay zekâ soyut bir arka plan üretiyor, üstüne logonuz, acente adınız, sloganınız, telefon ve web adresiniz şablonla basılıyor; dikey (9:16) Reels/hikâye kartı çıkıyor. Her basışta 3 intro (3 farklı yerleşim) üretiliyor; birine dokunup **Ana intro yap** diyorsunuz. Hazır bir video introyu (Canva, CapCut…) galeriden de ekleyebilirsiniz.
- Varsayılan slogan **"Güvenceniz yanınızda"** (yasaklı ifade içermiyor). Ayarlar > Intro'dan değiştirebilir ya da silebilirsiniz; değiştirince mevcut introlar otomatik yenileniyor.
- **Videoya ekleme:** Expo Go'da iki videoyu telefonda tek dosyada birleştirmek teknik olarak mümkün değil (yerel bir video modülü ve App Store derlemesi gerekiyor). Bu yüzden Stüdyo > **Videoya intro ekle** ekranı: videonuzu seçiyorsunuz, intro + video sırası önizlemede oynuyor, **Introyu Fotoğraflar'a kaydet** diyorsunuz; Instagram'da Reels oluştururken önce introyu sonra videoyu seçince Instagram birleştiriyor. "Başa ve sona" seçilirse intro iki kopya kaydediliyor.
- Varsayılan ekleme yeri **başa**. Stüdyo sekmesi artık açık: Videoya intro ekle, Intro, Şablonlar, Hashtagler.

## 11. adım — TestFlight hazırlığı
- Derleme için Apple Developer Program üyeliği (yıllık ücretli) ve ücretsiz Expo hesabı gerekiyor; ben hesap açamadığım için **derlemeyi yapmadım**, her şeyi hazır bıraktım. Adım adım Türkçe rehber: **`TESTFLIGHT.md`**.
- Expo'nun varsayılan simgesi yerine **Agently simgesi** yaptım: lacivert zemin üzerinde beyaz "A" ve küçük altın yıldız (`assets/icon.png`). Beğenmezseniz kendi simgenizi 1024×1024 PNG olarak aynı ada koymanız yeterli.
- Uygulama kimliği `app.agently.ios`. Apple "kullanımda" derse rehberdeki gibi değiştirilecek.
- Kodda hiçbir yerde "Elibollar" ya da sabit acente bilgisi yok; arkadaş acenteler kendi profillerini sihirbazla giriyor, veriler yalnızca kendi telefonlarında.
- İzin metinleri Türkçe: fotoğraf arşivi (logo, albüm, video seçimi), Fotoğraflar'a kaydetme (intro), bildirimler.
