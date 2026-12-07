# Meta başvurusu: "Facebook ile bağlan" tek düğmesi

Bu belge, acentelerin geliştirici hesabı açmadan **tek düğmeyle** Facebook ve Instagram bağlamasını sağlamak için Meta'ya yapılacak başvurunun hazır paketidir. Başvuruyu uygulama sahibi yapar; metinler aşağıda kopyalanmaya hazırdır.

> Neden gerekli? Bugünkü "Kolay kurulum" sihirbazında her acente kendi Meta uygulamasını oluşturur (geliştirme modu, onay gerektirmez). Tek bir Agently uygulamasının **başka işletmelerin** Sayfalarında paylaşım yapabilmesi için izinlerin **Advanced Access** (gelişmiş erişim) alması gerekir; bu da **İşletme doğrulaması (Business Verification)** ve **Uygulama incelemesi (App Review)** ister. Onay süresi genellikle 1–4 haftadır.

---

## 1. Hazırlık listesi

| Gerekli | Durum / not |
|---|---|
| Meta işletme portföyü (business.facebook.com) | Şirket adına açılmalı |
| Şirket belgeleri | Vergi levhası, ticaret sicil gazetesi ya da faaliyet belgesi; adres ve şirket adı belgedekiyle aynı olmalı |
| Şirkete ait alan adı ya da telefon | Doğrulama kodu e-posta (alan adlı) / SMS / telefonla gelir |
| Gizlilik politikası adresi | `docs/gizlilik-politikasi.html` (bkz. bölüm 6) |
| Veri silme adresi | `docs/veri-silme.html` |
| Uygulama simgesi 1024×1024 | `assets/icon.png` |
| iOS paket kimliği (Bundle ID) | `app.json` içindeki `ios.bundleIdentifier` |
| TestFlight sürümü | İnceleme ekibi için çalışan "Facebook ile bağlan" düğmesi (bölüm 7) |
| Ekran kaydı (screencast) | Her izin için ayrı ya da tek video (bölüm 5) |
| Test hesabı | İnceleme ekibinin giriş yapacağı test Facebook kullanıcısı + test Sayfası + bağlı Instagram işletme hesabı |

## 2. Uygulama ayarları (developers.facebook.com)

1. **Create App** → türü: **Business** (ya da kullanım alanlarından "Manage everything on your Page" + "Manage messaging & content on Instagram").
2. **App settings > Basic**
   - Display name: `Agently`
   - App domains: gizlilik sayfasının alan adı (ör. `kullanici.github.io`)
   - Privacy Policy URL: `https://<alan-adı>/gizlilik-politikasi.html`
   - User data deletion: "Data deletion instructions URL" → `https://<alan-adı>/veri-silme.html`
   - Category: **Business and pages**
   - App icon: 1024×1024
   - Platform ekle: **iOS** → Bundle ID girin.
3. **Facebook Login for Business** ürününü ekleyin; iOS için SDK yapılandırması (bölüm 7).
4. İşletme portföyünü uygulamaya bağlayın (**App settings > Basic > Business portfolio**).
5. **Business Verification**: business.facebook.com > Ayarlar > Güvenlik Merkezi > "Doğrulamayı başlat". Belgeleri yükleyin; sonuç genellikle birkaç gün ile 2 hafta arası.
6. Gerekirse **Tech Provider** olarak kayıt: başka işletmelerin varlıklarını yöneten uygulamalar için Meta bunu isteyebilir; panelde "Become a Tech Provider" adımı çıkarsa tamamlayın.

## 3. İstenecek izinler ve gerekçe metinleri (İngilizce, kopyalanmaya hazır)

Uygulama yalnızca acentenin **kendi** Sayfası ve Instagram işletme hesabı üzerinde çalışır. Her izin için "How will your app use this permission?" alanına aşağıdaki metni yapıştırın.

**pages_show_list**
> Agently is an iPhone app for insurance agencies that prepares social media posts and publishes them to the agency's own Facebook Page. After the agency logs in with Facebook, we use pages_show_list to list the Pages the user manages so they can choose which Page to connect. Only the Page name and ID are shown and stored on the device.

**pages_read_engagement**
> We use pages_read_engagement to read basic information about the connected Page (name, linked Instagram business account) and to confirm the connection works. It is also required to retrieve the Page access token used for publishing. Data is shown only to the Page admin inside the app and is stored only on their device.

**pages_manage_posts**
> The core feature of Agently is publishing posts that the agency has prepared and explicitly approved. We use pages_manage_posts to create and schedule photo posts on the agency's own Facebook Page at the time they choose, and to delete a scheduled post if they cancel it in the app. We never post without the user's approval.

**instagram_basic**
> We use instagram_basic to read the username and ID of the Instagram business account linked to the connected Facebook Page, so the user can see which account posts will go to and so we can publish to the correct account.

**instagram_content_publish**
> When the scheduled time arrives, Agently sends the user a notification; when they tap it and confirm, we use instagram_content_publish to publish the approved image(s) and caption (single image, carousel or story) to their own Instagram business account. Content is only published after explicit user action.

**read_insights** ve **instagram_manage_insights**
> Agently shows the agency how their own posts performed (reach, likes, comments, saves) on a simple performance screen so they can choose better topics. We use these permissions only to read aggregate metrics for posts the agency published through the app. No data about individual users is collected.

**business_management** (yalnızca Sayfa bir işletme portföyüne aitse gerekir)
> Many agencies manage their Page through a Meta business portfolio. We use business_management only so that Pages owned by the user's business portfolio appear in the Page list during login and can be connected. We do not create, edit or manage any business assets.

> İpucu: Kullanılmayan izni istemeyin; reddedilme nedenlerinin başında gelir. `business_management` olmadan test Sayfanız listede çıkıyorsa onu başvurudan çıkarın.

**Data handling soruları (Data Use Checkup / Data handling questions)**
- Data processors / service providers with access to Platform Data: **None** (no backend; data stays on the user's device).
- Responsible entity: başvuran şirket.
- Countries where data is processed: data is stored only on the user's device.
- Requests from public authorities: there is no server-side data to disclose.

## 4. İnceleme ekibine notlar (Notes for reviewer)

> Agently is an iOS app (no web version). Please install the TestFlight build from the link provided. Test credentials: Facebook test user <e-posta/şifre>, who is admin of the Page "<Test Sayfası>" linked to Instagram business account "@<test_hesabı>".
> Steps: 1) Open the app and complete the short setup (tap "Atla" to skip optional steps). 2) Go to Ayarlar (Settings) > Sosyal medya hesapları (Social accounts) > Facebook and tap "Facebook ile bağlan" (Connect with Facebook). 3) Approve permissions and select the test Page. 4) Open any prepared post under "Paylaşıma hazır" and tap "Onayla"; the post is scheduled on the Page (pages_manage_posts). 5) Tap "Instagram'da şimdi yayınla" to publish to Instagram (instagram_content_publish). 6) Open "Performans" to see post insights (read_insights, instagram_manage_insights).
> The app UI is in Turkish; the screencast includes English captions.

## 5. Ekran kaydı senaryosu (screencast)

Kayıt iPhone'da ekran kaydıyla yapılır; her bölümde ekrana kısa İngilizce açıklama yazısı ekleyin (iMovie/CapCut). Toplam 2–4 dakika.

1. **Açılış (10 sn)**: Uygulama açılır. Yazı: *"Agently – social media assistant for insurance agencies"*.
2. **Facebook girişi (30 sn)** – *pages_show_list, business_management*
   Ayarlar > Sosyal medya hesapları > Facebook > **Facebook ile bağlan**. Meta giriş ekranı, izin penceresi (tüm izinler görünür şekilde yavaşça kaydırın), Sayfa seçimi. Yazı: *"User logs in and selects the Page they manage."*
3. **Bağlantı ekranı (15 sn)** – *pages_read_engagement, instagram_basic*
   Bağlı Sayfa adı ve Instagram kullanıcı adı görünür. Yazı: *"The connected Page and linked Instagram business account are shown."*
4. **Facebook'ta planlama (40 sn)** – *pages_manage_posts*
   Bir içeriği açın, görsel ve metni gösterin, paylaşım saatini seçip **Onayla**. Ardından Facebook Sayfasında (Meta Business Suite > Planlanmış) gönderinin göründüğünü gösterin. Yazı: *"After approval the post is scheduled on the Page."*
5. **Instagram'da yayın (40 sn)** – *instagram_content_publish*
   Bildirime dokunun (ya da "Instagram'da şimdi yayınla"), adımlar ilerler, "Yayınlandı". Instagram uygulamasında gönderiyi gösterin. Yazı: *"User confirms and the post is published to their Instagram business account."*
6. **Performans (30 sn)** – *read_insights, instagram_manage_insights*
   Performans ekranında paylaşım rakamları. Yazı: *"Aggregate metrics for the agency's own posts."*
7. **Bağlantıyı kaldırma (15 sn)**: Bağlantıyı kaldır → anahtar silinir. Yazı: *"User can disconnect at any time; data is deleted from the device."*

## 6. Gizlilik ve veri silme sayfalarını yayınlama

`docs/` klasöründeki iki HTML sayfası hazırdır. Önce içindeki **[İLETİŞİM E-POSTASI]** alanlarını şirket e-postasıyla değiştirin. Ücretsiz yayın seçenekleri:

- **GitHub Pages**: Depoda Settings > Pages > Source: `main` dalı, klasör `/docs`. Adres: `https://<kullanıcı>.github.io/<depo>/gizlilik-politikasi.html`. (Depo gizliyse GitHub Pages ücretli plan isteyebilir; bu durumda yalnızca bu iki dosyayı içeren ayrı, herkese açık bir depo açın.)
- **Netlify Drop** (app.netlify.com/drop): `docs` klasörünü sürükleyip bırakın.
- Şirketin kendi web sitesi varsa oraya yüklemek en güvenilir seçenektir.

## 7. Uygulama tarafı: TestFlight ve "Facebook ile bağlan"

Facebook girişi Expo Go içinde çalışmaz; inceleme için **TestFlight** sürümü gerekir (`eas build -p ios` ve `eas submit`).

Onay sonrası (ya da inceleme için) uygulamaya eklenecekler:
1. `react-native-fbsdk-next` paketi ve `app.json` eklentisi: `appID`, `clientToken` (App settings > Advanced), `displayName: "Agently"`, `scheme: fb<APP_ID>`.
2. Düğme: `LoginManager.logInWithPermissions(META_PERMISSIONS)` → `AccessToken.getCurrentAccessToken()`. iOS SDK'nın verdiği kullanıcı anahtarı uzun süreli (yaklaşık 60 gün) olduğundan sunucu ve gizli kod gerekmez; bundan alınan Sayfa anahtarı süresizdir. Mevcut `fetchPages()` ve `connectPage()` aynen kullanılır.
3. "Kolay kurulum" sihirbazı ve elle kurulum, onay gelene kadar (ve yedek olarak) kalır.

Uygulama kimliği (App ID) ve client token hazır olduğunda bunları ileterek düğmenin bağlanmasını isteyebilirsiniz.

## 8. Sık reddedilme nedenleri

- Ekran kaydında izin penceresi ya da iznin kullanıldığı yer görünmüyor.
- Test hesabı/şifre verilmemiş ya da iki adımlı doğrulama açık.
- Gizlilik politikası adresi açılmıyor veya uygulama adını içermiyor.
- Kullanılmayan izin istenmiş.
- İşletme doğrulaması tamamlanmadan Advanced Access istenmiş.

Kaynaklar: Meta for Developers – App Review, Business Verification, Access Levels (developers.facebook.com/docs/app-review, /docs/development/release/business-verification, /docs/graph-api/overview/access-levels), Facebook Login for iOS (/docs/facebook-login/ios).
