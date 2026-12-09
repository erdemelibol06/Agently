# Agently'yi Apple Developer üyeliği olmadan tek iPhone'a kurma

Ücretli Apple Developer üyeliği (TestFlight) olmadan, **ücretsiz Apple kimliğinizle** tek bir iPhone'a kurulum. Araç: **SideStore** (ücretsiz, açık kaynak).

## Nasıl çalışır

1. GitHub, uygulamanın iPhone dosyasını (`Agently.ipa`, imzasız) ücretsiz Mac makinelerinde derler: **Actions > iPhone IPA (imzasız) > Run workflow**. Bitince dosya **Releases > ios-son** sayfasındadır (iPhone'dan Safari ile indirilebilir).
2. SideStore bu dosyayı sizin Apple kimliğinizle imzalayıp iPhone'a kurar.

## Bir kez yapılacaklar (bilgisayar bir kez gerekir; Windows ya da Mac)

1. **iPhone'da Geliştirici Modu:** Ayarlar > Gizlilik ve Güvenlik > Geliştirici Modu > Aç (telefon yeniden başlar). Seçenek görünmüyorsa SideStore kurulduktan sonra çıkar.
2. **SideStore'u kurun:** Bilgisayarda sidestore.io sitesindeki güncel kurulum yönergesini izleyin. Kısaca: iPhone'u kabloyla bağlarsınız, kurulum aracı Apple kimliğinizle giriş ister, SideStore'u ve "eşleştirme dosyasını" (pairing file) telefona yükler. Apple kimliği şifrenizi yalnızca bu araca girin, kimseye yazmayın.
3. **Güven:** iPhone'da Ayarlar > Genel > VPN ve Cihaz Yönetimi > Apple kimliğiniz > Güven.
4. **Yenileme bağlantısı:** SideStore, uygulamaları telefondan yenileyebilmek için App Store'daki ücretsiz **LocalDevVPN** uygulamasını kullanır (SideStore ilk açılışta yönlendirir). Bilgisayar bundan sonra gerekmez.

## Agently'yi kurma ve güncelleme

1. iPhone'da Safari ile GitHub'daki **Releases > ios-son** sayfasını açın, `Agently.ipa`'yı indirin (Dosyalar > İndirilenler'e iner).
2. SideStore > **My Apps** > sol üstteki **+** > `Agently.ipa` dosyasını seçin. Kurulum 1–2 dakika sürer.
3. Güncelleme: yeni `Agently.ipa`'yı indirip aynı şekilde kurun. **Verileriniz silinmez** (aynı uygulama kimliği).

## 7 günlük yenileme

Ücretsiz Apple kimliğiyle imzalanan uygulamalar 7 günde bir yenilenmelidir. SideStore > My Apps > **Refresh All** (LocalDevVPN açıkken). Süre dolarsa uygulama açılmaz ama **veriler silinmez**; yenileyince kaldığı yerden devam eder.

## Sınırlar

| Konu | Durum |
|---|---|
| Uygulamanın tüm ekranları, yapay zekâ, paylaşım, Facebook/Instagram | Çalışır |
| Animasyon üret, uygulama içi video | Çalışır (iPhone'a özel kod bu derlemede var) |
| Paylaşım saati hatırlatmaları, haftalık özet | Çalışır (telefonun kendi bildirimleri) |
| Gündem anlık bildirimleri (GitHub'dan gelen haber uyarıları) | **Çalışmaz**: ücretsiz kimlik uzaktan bildirim izni vermez. Gündem ekranı uygulama açılınca yine güncellenir. |
| Aynı anda en fazla 3 uygulama (SideStore dâhil) | Ücretsiz kimlik sınırı |

## Expo Go'daki verileri taşıma

Expo Go'da: Ayarlar > Yedekleme > **Yedek al ve kaydet** (Dosyalar'a kaydedin). Yeni Agently'de: Ayarlar > Yedekleme > **Yedek dosyası seç** > Geri yükle.
