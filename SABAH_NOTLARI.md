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
7. **Stüdyo > Video hazırla**: bir gün seçip **Senaryo yaz**; sahne istemlerini bir video aracına yapıştırın, çıkan videoyu **Videoyu seç ve güne ekle** ile o günün Havuz'una koyun. (Intro bölümü kaldırıldı.)
8. **Havuz > şablon**: bir ürün gününde **Bilgi kartları** grubundan Soru-cevap / Kontrol listesi / İkonlu kart / Karusel deneyin; kart yazılarını **Düzenle**'den değiştirin.

## Sizden yanıt beklediğim konular
- **"+" ile ayarlar düğmesinin üst üste gelmesi:** Bu düğmenin Expo Go'nun kendi geliştirici düğmesi olduğunu düşünüyorum (TestFlight sürümünde görünmez). Değilse bir ekran görüntüsü atın, hemen düzelteyim.
- Sözlük açıklamaları ve kaynak adresleri canlı siteden doğrulanamadı (7. ve 8. adım notları).
- TestFlight için Apple Developer hesabı gerekiyor; açtığınızda `TESTFLIGHT.md`'deki adımları birlikte yapabiliriz.

## Gece ikinci tur — plandaki eksiklerin tamamlanması
Planı baştan sona yeniden okuyup eksik kalan maddeleri tamamladım:
- **Hikâye (9:16):** Plan "kare gönderi, hikâye ve Reels için ayrı şablonlar" diyordu. Artık onaylanan her içeriğin bir de hikâye sürümü hazırlanıyor (bulanık zemin + ortada şablonlu gönderi; Instagram'ın üst/alt alanları boş kalıyor). Hikâye şablonu ayrı seçiliyor (Ayarlar > Şablonlar; varsayılan "Alt kart"). Hazır detayında **Gönderi / Hikâye** seçip paylaşıyorsunuz. Reels tarafı Intro bölümüyle karşılanıyor.
- **Hashtag kuralı (10–15):** Konum etiketleri her zaman ekleniyor ve listenin başına alındı. Ayarlarda konum yazmadıysanız **profil/şube adresinizden** çıkarılıyor (ör. "Yenikent Mah. … Sincan/Ankara" → #Yenikent #Sincan #Ankara). Sigorta günlerinde etiket 10'dan azsa satış içermeyen genel etiketlerle (#SigortaBilinci gibi) tamamlanıyor; anma/milli/dini günlerde tamamlama yapılmıyor. En fazla etiket seçenekleri 10/12/15.
- **Gündem etiketleri:** Plan "paylaşımdan bir gün önce eklenir ve onaya düşer" diyordu. Paylaşımdan 24 saat önce "Yarın paylaşım var" bildirimi geliyor; Hazır detayında **Gündem etiketleri** alanına yazıyorsunuz ya da **Öner** ile yapay zekâdan 5 öneri alıyorsunuz, **Etiketleri onayla** ile ekleniyor. Yapay zekâ güncel haberleri bilemez; bu yüzden yalnızca tarih/mevsim/döneme göre genel öneri istiyorum, maç gibi güncel olayları sizin yazmanız gerekir. Toplam 15'i geçerse gündem etiketleri korunup genel etiketler kırpılıyor.
- **Albüm fotoğrafları:** "Dışarıdan görsel ekle" ekranının başında albümleriniz çıkıyor; fotoğrafa dokununca o günün alternatiflerine ekleniyor ve şablon üstüne basılıyor.
- **Kaldırılan görsel:** Plan "beğenilmeyen görsel kaldırılır ve başka bir modelle yeniden üretilir" diyordu. Artık **Kaldır** deyince yerine yeni bir görsel üretiliyor; kaldırılan görseli üreten hizmet sıranın sonuna alınıyor (başka hizmet yoksa yine o kullanılır).
- **Gerçek çalıştırma testi:** Telefona erişimim olmadığı için uygulamayı tarayıcıda (web sürümünde) otomatik olarak çalıştırdım: kurulum sihirbazının 5 adımı, tüm sekmeler, Ayarlar bölümleri, Hazır detayı (hikâye, gündem etiketi, metin düzenleme, paylaşıldı işaretleme), Havuz, Intro, Stüdyo, Videoya intro ekle ekranları **hatasız** açıldı; bildirimlerin doğru saatlere kurulduğunu da doğruladım. Fotoğraf seçme, paylaşım menüsü, bildirimin kendisi ve görsel kaydetme gibi yalnızca iPhone'da çalışan kısımları bu yolla deneyemedim; sabah telefonda bunlara özellikle bakın.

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

## Özel hizmet (OpenAI uyumlu)
- Ayarlar > Yapay zekâ modelleri'nin en altında **"Özel hizmet (OpenAI uyumlu)"** var. Adres (https zorunlu), API anahtarı ve model adı girilir; **Test et** ile denenir.
- Varsayılan olarak **kapalı** ve metin sırasının **en sonunda**: ücretsiz hizmetlerin kotası dolunca devreye girer. Yalnızca metin yazımında kullanılır.
- Güvenlik: şifresiz (http) adres, yerel ağ adresi ve kullanıcı adı/şifre içeren adres kabul edilmez; anahtar telefonun güvenli deposunda (Keychain) durur. Ekranda aracı/yeniden satıcı siteleri girmeme uyarısı var.

## Logo, premium şablonlar ve görsel kalitesi
- **Logo:** artık yalnızca yüklediğiniz logo, kendi en-boy oranıyla çiziliyor; etrafına uzatılmış kutu/zemin eklenmiyor. Logonuz beyazsa ve açık renkli şablonda (Editoryal, Alt kart) görünmüyorsa Ayarlar > Şablonlar > **Logo zemini**'nden "Açık" ya da "Koyu" seçin; logonun hemen arkasına dar bir zemin konur.
- **Yeni modern şablonlar** (varsayılan artık bunlar): **Gradyan** (tam görsel + marka renginde derin geçiş, büyük başlık), **Cam panel** (buzlu cam kart), **Dinamik** (eğik marka bloğu ve altın şerit), **Editoryal** (dergi düzeni, krem zemin). Eski 4 şablon "Klasik" grubunda duruyor. Hikâye için varsayılan Cam panel.
- Başlığın üstünde küçük **tarih etiketi** (ör. "5 ARALIK") var; Şablonlar ekranından kapatılabilir.
- **Görseller:** yapay zekâya giden tarifler zenginleştirildi: sinematik ışık, profesyonel reklam fotoğrafı kalitesi, konuyu anlatan 3-4 somut detay, katmanlı kompozisyon. 3 alternatif artık "sinematik fotoğraf / editoryal yaşam fotoğrafı / premium 3D" (eski düz çizim stili kaldırıldı). Cloudflare görselleri daha fazla adımla (8) üretiliyor. Sabah birkaç günü **Yenile** ile yeniden üretip karşılaştırın.

## Video, gün kapatma, yeni günler ve gündem
- **Hazır video:** Havuz'da **Dışarıdan görsel ya da video ekle > Galeriden video seç**. Video şablonsuz, olduğu gibi paylaşılır; metin ve etiketler yine hazırlanır. Hazır ekranında video oynar, Paylaş ile Instagram (Reels) ya da Facebook'a gider.
- **Günü kapat:** Havuz'da gün adının yanındaki **Günü kapat** düğmesi o günün alternatiflerini siler ve bir daha üretmez. Tekrar açmak için Ayarlar > Önemli günler.
- **Atatürk'lü günler:** Yapay zekâ Atatürk'ü çizmez. 10 Kasım, 29 Ekim, 19 Mayıs, 30 Ağustos, 23 Nisan, Atatürk'ün Ankara'ya gelişi gibi günlerde:
  - İlk alternatif, Ayarlar > Fotoğraf albümleri'ndeki **"Atatürk ve Milli Günler"** albümünden gelir. Albüm otomatik oluşturuldu; içine gerçek fotoğraflar ekleyin.
  - Sonraki alternatifler önce Pexels/Pixabay'deki gerçek fotoğraflardan aranır (Atatürk, Anıtkabir, Ankara). Yapay zekâ yalnızca o günü anlatan sembolik bir sahne çizer; Ankara'ya geliş günü için örneğin 1919 kışında kaleye doğru gelen otomobil ve karşılayan halk.
  - Ankara, İstanbul, Çanakkale gibi yer adları artık o günün görsel tarifinde korunuyor.
- **Görsel tarifleri:** listedeki tüm günlerin sahneleri daha ayrıntılı ve konuya özel olacak şekilde yeniden yazıldı.
- **Gün sayısı 46'dan 93'e çıktı.** Eklenenler:
  - İstanbul'un Fethi, Polis Haftası, Avukatlar Günü, Hemşireler Günü, Eczacılık Günü, Dünya Çiftçiler Günü, Jandarma'nın kuruluşu, Basın Bayramı, Muhtarlar Günü, Gaziler Günü.
  - İstiklal Marşı'nın kabulü, Harf Devrimi.
  - Dünya Şoförler Günü, Trafik Kazası Kurbanlarını Anma Günü, Dünya İlk Yardım Günü.
  - Orman Haftası, Su, Çevre, Sigarasız, Kalp, Turizm, Yaşlılar, Hayvanları Koruma, Çocuk Hakları, Engelliler günleri ve 25 Kasım.
  - 21 şehrin kurtuluş günü ve Hatay'ın anavatana katılışı.
  - "Doktorlar günü" olarak Tıp Bayramı (14 Mart) zaten listedeydi.
- **Şehir günleri:** kurtuluş günleri yalnızca profil ya da şube adresinde o şehir geçiyorsa varsayılan olarak açık. Diğer şehirlerinkini Ayarlar > Önemli günler > Şehir günleri'nden açabilirsiniz.
- Bazı meslek günlerinin (ör. Diş Hekimleri, Muhasebeciler) tarihini güvenilir bir kaynaktan doğrulayamadığım için eklemedim. İsterseniz tarihini söyleyin ya da Takvim'den "Özel gün ekle" ile ekleyin.
- **Gündem:** Stüdyo > **Gündem** ekranı Google'ın Türkiye gündem listesini gösterir.
  - **İçerik hazırla** deyince başlığı ve tonu (Tebrik / Bilgi / Geçmiş olsun) seçersiniz. Bugün için 3 görsel ve metin Havuz'da hazırlanır. Kulüp arması, logo ve gerçek kişi kullanılmaz.
  - Siyaset, ölüm ve suç konuları "hassas" olarak gizlenir.
  - Uygulama kapalıyken bildirim için GitHub'da ücretsiz saatlik görev var. Kurulum adımları **`GUNDEM.md`** dosyasında; Expo hesabı (eas init) ve GitHub'a bir gizli değer eklemek gerekiyor.

## Sigorta ürünleri
- Stüdyo → **Sigorta ürünleri**: trafik, kasko, İMM, DASK, konut, işyeri, tamamlayıcı ve özel sağlık, seyahat, ferdi kaza, hayat, BES, nakliyat, sorumluluk, tarım, evcil hayvan, tekne ve zorunlu koltuk sigortası (18 ürün).
- Her ürünün konuları var (Nedir, Neleri kapsar, Kimler için, Hasar anında ne yapmalı, Bilmeniz gerekenler). Konu seçip tarih verince 3 görsel ve paylaşım metni Havuz'da hazırlanır.
- Metinler yalnızca ürün bilgileriyle yazılır; paylaşım metninde (ürün ve sözlük) kaynak satırı yoktur. Havuz'daki "Kaynak kontrolü" kartı kaynakta olmayan rakamları ve kesin vaatleri gösterir; sorun varsa onaydan önce uyarır.
- Kaynak güncelleme (TSB, SEDDK) taramasında bir ürünle ilgili yeni başlık çıkarsa ürün listesinde "Kontrol" rozeti, ürün sayfasında ve Havuz'da uyarı görünür; "Kontrol ettim" ile kapatılır.
- Haftalık ürün serisi varsayılan olarak açık: her Pazartesi sıradaki ürün konusu Takvim'e gelir. Ürünler ekranından kapatılabilir ya da günü değiştirilebilir.
- Ürün ve sözlük görsellerinde tarih yazmaz.
- Ürün sayfasında "Bu ürün için paylaşım yap" anahtarı: kapatılan ürün seriye girmez, listede "Paylaşım dışı ürünler" bölümünde durur. Zorunlu koltuk sigortası başlangıçta kapalı.
- "Mesleki sorumluluk" grubu: genel, hekim (zorunlu), avukat, mali müşavir ve muhasebeci, mühendis ve mimar, eczacı.
- "Ürün ekle", "Düzenle" ve "Benzerini oluştur" ile kendi ürünlerinizi ve çeşitlerinizi ekleyebilirsiniz; eklediğiniz ürün silinebilir, düzenlenen hazır ürün "Hazır hâline döndür" ile ilk hâline döner.

## Görsel çeşitliliği ve sözlük yönetimi
- Her sigorta ürününün artık birden çok hikâyeli sahnesi var (ör. trafik: kaza sonrası tespit, yolda kalan sürücü, hasarlı tampon, çekici). Bir günün 3 alternatifi 3 farklı sahneyle gelir; "Hasar anında ne yapmalı?" konusunda hasar anları kullanılır. Ürünlerde 3D çizim yerine yalnızca fotoğraf gerçekçiliğinde stiller.
- Yeni görsel modelleri: Lucid Origin ve FLUX.2 (ikisi de mevcut Cloudflare anahtarıyla, ek kayıt yok). Sırada en başta; Cloudflare'ın günlük ücretsiz payı dolunca otomatik olarak FLUX.1 ve diğerlerine geçilir.
- Sigorta Sözlüğü: "Terim ekle", "Düzenle", "Seriden çıkar / Seriye geri al", eklenen terimi "Sil", düzenlenen terimi "Hazır hâline döndür".

