# Agently – TestFlight ile dağıtım

Bu rehber uygulamayı Expo Go'dan çıkarıp kendi iPhone'unuza ve arkadaş acentelere **TestFlight** ile yüklemek içindir. Her adım bir kez yapılır; sonraki sürümlerde yalnızca 4. ve 5. adımlar tekrarlanır.

## Gerekenler

| Ne | Not |
|---|---|
| Apple Developer Program üyeliği | Yıllık ücretli (developer.apple.com/programs). Bireysel ya da şirket adına açılabilir. Onay birkaç gün sürebilir. |
| Expo hesabı | Ücretsiz (expo.dev). EAS Build'in ücretsiz planı ayda sınırlı sayıda iOS derlemesi verir; TestFlight için yeterlidir. |
| Bilgisayar | Mac gerekmez. Derleme Expo'nun sunucularında yapılır. Windows ya da Mac'te Node.js yeterli. |

## 1. Araçları kurun

```bash
npm install -g eas-cli
eas login
```

## 2. Projeyi Expo hesabına bağlayın (bir kez)

Proje klasöründe:

```bash
eas init
```

Bu komut `app.json` içine proje kimliğini (`extra.eas.projectId`) ve hesabınızı (`owner`) yazar. Değişikliği GitHub'a gönderin.

## 3. Uygulama kimliği

`app.json` içindeki `ios.bundleIdentifier` şu an **app.agently.ios**. Bu kimlik App Store'da tek olmalıdır; Apple "kullanımda" derse örneğin `com.<sizin-adınız>.agently` yapın. Değiştirdikten sonra bir daha değiştirmeyin (değişirse TestFlight'ta ayrı uygulama sayılır).

## 4. iOS derlemesi

```bash
eas build --platform ios --profile production
```

- İlk seferde Apple hesabınızla giriş ister; sertifika ve provisioning profilini **EAS kendisi oluşturur** ("Let EAS handle it" seçeneklerine Evet deyin).
- Derleme 15–30 dakika sürer. Bitince expo.dev'de bağlantısı görünür.
- Sürüm numarası (`buildNumber`) her derlemede otomatik artar (`eas.json` > `autoIncrement`).

## 5. TestFlight'a gönderin

```bash
eas submit --platform ios --latest
```

- İlk seferde App Store Connect'te uygulama kaydını kendisi açar (uygulama adı: **Agently**). "Agently" adı App Store'da alınmışsa App Store Connect'te farklı bir görünen ad (ör. "Agently Sigorta İçerik") seçmeniz istenir; telefondaki simge adı yine Agently kalır.
- Gönderimden sonra Apple derlemeyi 5–30 dakika işler. App Store Connect > Uygulamam > **TestFlight** sekmesinde görünür.
- "Export Compliance" (şifreleme) sorusu çıkmaz; `app.json` içinde standart şifreleme dışında bir şey kullanılmadığı belirtildi.

## 6. Kendinize ve arkadaş acentelere yükleme

**Kendiniz (iç test):** App Store Connect > Kullanıcılar ve Erişim'de hesabınız zaten var. TestFlight > İç Test > yeni grup > kendinizi ekleyin. iPhone'a App Store'dan **TestFlight** uygulamasını indirin; davet gelir, **Yükle** deyin.

**Arkadaş acenteler (dış test):**
1. TestFlight > Dış Test > yeni grup (ör. "Acenteler").
2. Derlemeyi gruba ekleyin. İlk dış sürüm için Apple kısa bir **Beta İnceleme** yapar (genelde 1 gün). Test bilgileri kısmına "Sigorta acenteleri için sosyal medya içerik hazırlama uygulaması; giriş gerekmez" yazmanız yeterli.
3. Onaydan sonra **Herkese açık bağlantı** oluşturup WhatsApp ile paylaşabilir ya da e-posta adresleriyle davet edebilirsiniz (en fazla 10.000 kişi).
4. TestFlight sürümleri **90 gün** geçerlidir; süre dolmadan yeni derleme göndermek gerekir.

## Arkadaş kopyaları hakkında

- Uygulamada hiçbir acenteye ait sabit bilgi yoktur. Her kullanıcı ilk açılışta kurulum sihirbazıyla **kendi** acente adını, logosunu, renklerini, telefonunu ve yapay zekâ anahtarlarını girer.
- Tüm veriler yalnızca o kişinin telefonunda durur (sunucu yok). Bir kullanıcının içerikleri, anahtarları ya da ayarları diğerine geçmez.
- Yapay zekâ anahtarları kişiseldir; her acente kendi ücretsiz anahtarlarını almalıdır (Ayarlar > Yapay zekâ modelleri'ndeki adımlar).

## Expo Go ile farklar

TestFlight sürümü Expo Go ile aynı kodu çalıştırır. Ek olarak:
- Ana ekran simgesi ve açılış ekranı Agently'nin kendi simgesidir.
- Expo Go'nun sağ alttaki geliştirici (ayarlar) düğmesi **görünmez**. Takvimdeki "+" düğmesiyle üst üste gelen düğme buysa, sorun TestFlight sürümünde olmaz.
- Bildirimler uygulama adıyla gelir.

## Sık sorunlar

| Belirti | Çözüm |
|---|---|
| `eas build` "bundle identifier not available" | 3. adımdaki kimliği değiştirin. |
| Apple girişinde iki adımlı doğrulama kodu | Telefonunuza gelen kodu terminale yazın. |
| TestFlight'ta "Eksik uyumluluk" | App Store Connect'te derlemeye girip "Hayır, şifreleme kullanmıyor" seçin. |
| Derleme "credits" hatası | Expo ücretsiz plan aylık derleme hakkı dolmuştur; ay başını bekleyin ya da `eas build --local` (Mac + Xcode gerekir). |
