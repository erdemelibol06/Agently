# Sabah notları (gece yapılanlar)

Erdem uyurken 5–11. adımlar sırayla yapıldı. Her adım ayrı commit ve ayrı dal (`claude/adim-N-...`) olarak GitHub'a gönderildi; `main` en son hâli içerir. Aşağıda **kendi başıma verdiğim kararlar** var; beğenmediğiniz olursa söyleyin, değiştiririm.

## Deneme
```
git pull
npm install
npx expo start
```
Yeni paketler eklendi (şablon görseli kaydetme, bildirim, paylaşım, video), bu yüzden `npm install` gerekli.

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
