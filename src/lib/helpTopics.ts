/**
 * Yardım ve sık sorulanlar: kullanıcının geliştiriciye sormadan çözebilmesi için adım adım yanıtlar.
 * Her yanıt "**kalın**" ile basılacak düğme/menü adlarını gösterir; `route` çözüm ekranını açar.
 */

export interface HelpTopic {
  id: string;
  category: string;
  q: string;
  steps: string[];
  route?: string;
  routeLabel?: string;
}

export const HELP_CATEGORIES = ['Günlük kullanım', 'Sosyal medya', 'Ana ekran ve bildirimler', 'Veri ve yedek', 'Giriş ve güvenlik', 'Yapay zekâ', 'Sorun giderme'] as const;

export const HELP_TOPICS: HelpTopic[] = [
  // Günlük kullanım
  {
    id: 'akis',
    category: 'Günlük kullanım',
    q: 'Uygulama nasıl çalışıyor? Bir paylaşım nasıl hazırlanır?',
    steps: [
      "Önemli günler, sigorta ürünleri, Sigorta Sözlüğü ve gündem konuları **Havuz**'a gelir.",
      '**Havuz > Hazırlanacak**: uygulama her gün için görsel alternatifleri ve metin hazırlar.',
      "**Havuz > Seçim bekliyor**: bir güne dokunun, görseli ve şablonu seçin, metni gözden geçirip **Onayla**'ya basın.",
      'Onaylanan içerik paylaşım saatinde Facebook\'ta kendiliğinden yayınlanır, ardından sunucu Instagram\'a aktarır.',
      'Hızlı yol: Seçim bekliyor listesinde bir günü **sola kaydırıp** "İlk görselle onayla".',
    ],
    route: '/havuz',
    routeLabel: "Havuz'u aç",
  },
  {
    id: 'haftalik-hikaye',
    category: 'Günlük kullanım',
    q: 'Pazartesi ve cuma tebriklerini yalnızca hikâye olarak nasıl paylaşırım?',
    steps: [
      '**Ayarlar > Haftalık hikâyeler**i açın; pazartesi "Mutlu haftalar", cuma "Hayırlı cumalar" ve saati (varsayılan 07.00) seçin.',
      "Önümüzdeki 4 ayın hikâye görselleri **Havuz**'da sırayla hazırlanır; her birini kontrol edip onaylayın.",
      'Onaylanan hikâyeyi saati gelince sunucu Facebook ve Instagram hikâyesinde paylaşır; akışa gönderi düşmez.',
      'Sunucu paylaşımı için Facebook Sayfası ve Instagram bağlı, uygulama da web sürümüne bağlı olmalı; değilse saatinde bildirim gelir, elle paylaşırsınız.',
    ],
    route: '/haftalik-hikaye',
    routeLabel: 'Haftalık hikâyeler',
  },
  {
    id: 'toplu',
    category: 'Günlük kullanım',
    q: 'Haftalarca/aylarca ileriye nasıl plan yaparım?',
    steps: [
      '**Toplu hazırla** ekranı önümüzdeki 14 günün hazır günlerini tek seferde onaylar.',
      "**Takvim**'de hangi günlerin dolu, hangilerinin boş olduğunu görürsünüz; boş güne dokunup içerik ekleyebilirsiniz.",
      'Boş gün kalırsa sunucu sabah 09.00\'da bildirim gönderir (Ayarlar > Ana ekran ve bildirimler > Planlama hatırlatması).',
      'Önemli günleri açıp kapatmak için **İçerik > Önemli günler**; kendi özel gününüzü de oradan eklersiniz.',
    ],
    route: '/toplu-hazirla',
    routeLabel: 'Toplu hazırla',
  },
  {
    id: 'degistir',
    category: 'Günlük kullanım',
    q: 'Onayladığım bir içeriği değiştirmek ya da silmek istiyorum',
    steps: [
      "**Havuz > Onaylanan**'da içeriğe dokunun.",
      'Metni, paylaşım saatini düzenleyebilir ya da içeriği kaldırabilirsiniz.',
      "Facebook'ta planlanmış gönderi de kendiliğinden güncellenir ya da silinir.",
    ],
    route: '/havuz?bolum=onayli',
    routeLabel: 'Onaylananları aç',
  },
  {
    id: 'gorsel-kotu',
    category: 'Günlük kullanım',
    q: 'Görsel beğenmedim ya da görsel üretilemedi',
    steps: [
      "Gün ekranında **Görselleri yenile** ile yeni alternatifler isteyin; farklı bir model denenir.",
      'Hangi sahnelerin çizileceğini **İçerik > Görsel istemleri**\'nden değiştirebilirsiniz.',
      "Kendi fotoğrafınızı kullanmak için gün ekranında **Kendi görselimi ekle**'ye basın; Galeri'den ya da Fotoğraflar'dan seçebilirsiniz.",
      'Sürekli üretilemiyorsa yapay zekâ anahtarlarınızı kontrol edin (Yapay zekâ başlığına bakın).',
    ],
    route: '/istemler',
    routeLabel: 'Görsel istemleri',
  },
  {
    id: 'video',
    category: 'Günlük kullanım',
    q: 'Reels (video) nasıl hazırlanır? Videoya ses nasıl eklenir?',
    steps: [
      "Havuz'da günü açın ve **Video üret**'e basın: senaryo yazılır, ücretsiz yolla video üretilir ve bitince günün alternatiflerine eklenir. Sigorta ürünlerinde web sürümünde 3D sahneli video hazırlanır.",
      'Seslendirme için aynı yerde **Kadın sesi / Erkek sesi / Sessiz** seçin (Gemini anahtarı gerekir).',
      "Hazır bir videoya ses eklemek için **İçerik > Galeri**'de videoyu açıp **Ses ekle**'ye basın (web); sesli hâli yeni kayıt olur, asıl video kalır.",
      'Senaryoyu değiştirmek ya da ücretli model kullanmak için **Ayrıntılı video**; ücretli modeller her zaman tahmini ücreti sorarak çalışır.',
      "Videolar Instagram'a sunucuyla aktarılmaz; onları Instagram uygulamasından elle paylaşın.",
    ],
    route: '/galeri',
    routeLabel: "Galeri'yi aç",
  },
  {
    id: 'reklam',
    category: 'Günlük kullanım',
    q: 'Ürünleri tanıtan reklam afişi nasıl hazırlanır?',
    steps: [
      "**İçerik > Reklamlar > Yeni reklam**: logonuz, başlık, ürün kartları ve çağrı düğmesiyle örnek bir tasarım açılır, metinler yapay zekâyla yazılır.",
      'Şablonu seçin, **Görselleri oluştur** ile arka plan ve kart görsellerini çizdirin; yazıları istediğiniz gibi değiştirin. Değişiklikler kendiliğinden kaydedilir.',
      '**Paylaşım zamanı**nı seçip **Paylaşıma ekle**: görsel (isterseniz hikâye sürümüyle) Paylaşıma hazır listesine eklenir.',
      'Reklam yazılarında yasaklı bir ifade varsa ekranda kırmızı uyarı çıkar ve düzeltilene kadar paylaşıma eklenmez.',
    ],
    route: '/reklamlar',
    routeLabel: 'Reklamlar',
  },

  // Sosyal medya
  {
    id: 'fb-yenile',
    category: 'Sosyal medya',
    q: 'Facebook bağlantısının süresi doldu / paylaşımlar Facebook\'a gitmiyor',
    steps: [
      '**Ayarlar > Sosyal medya hesapları > Facebook**\'u açın.',
      'Bağlıysa **Anahtarı yenile (süresi dolduysa)**\'ya, bağlı değilse **Daha önce kurdum**\'a basın.',
      "Graph API Gezgini'nden yeni anahtar alın (1. adım), **App settings > Basic**'ten **App secret**'ı kopyalayın (2. adım).",
      "İkisini yapıştırıp **Bağlan**'a basın. Gizli kodu girdiğiniz için bağlantının süresi bir daha dolmaz.",
      'Kontrol: **Durum ve sorun giderme** ekranında Facebook "Yolunda" görünmeli.',
    ],
    route: '/sosyal/facebook',
    routeLabel: 'Facebook ekranı',
  },
  {
    id: 'ig-gitmedi',
    category: 'Sosyal medya',
    q: "Facebook'ta yayınlandı ama Instagram'a gitmedi",
    steps: [
      "Instagram'a aktarımı sunucu yapar: Facebook'ta yayınlanan gönderiyi 5 dakika içinde Instagram'a taşır.",
      '**Durum ve sorun giderme** ekranında Instagram aktarımının son sonucunu görün; **Instagram aktarımını şimdi dene** ile hemen çalıştırın.',
      '"Süresi dolmuş" yazıyorsa Facebook bağlantısını yenileyin (yukarıdaki konu).',
      'Videolar aktarılmaz; onları Instagram uygulamasından elle paylaşın. Aktarılan gönderinin Instagram hikâyesini de sunucu paylaşır.',
      "Tek bir içeriği hemen göndermek için içeriği açıp **Paylaş**'a basın; Instagram bağlıysa hemen yayınlanır.",
    ],
    route: '/durum',
    routeLabel: 'Durum ekranı',
  },
  {
    id: 'linkedin',
    category: 'Sosyal medya',
    q: 'LinkedIn anahtarının süresi doldu',
    steps: [
      'LinkedIn anahtarları 60 gün geçerlidir; süre dolmadan Durum ekranı uyarır.',
      '**Ayarlar > Sosyal medya hesapları > LinkedIn**\'de **Bağlantıyı kaldır**\'a basın.',
      "**Token Generator**'ı açıp yeni anahtar alın (kurulumun 4. adımı) ve yapıştırıp **Bağlan**.",
    ],
    route: '/sosyal/linkedin',
    routeLabel: 'LinkedIn ekranı',
  },
  {
    id: 'x-tiktok',
    category: 'Sosyal medya',
    q: "X ve TikTok'ta neden otomatik paylaşım yok?",
    steps: [
      "X'in paylaşım servisi ücretli, TikTok'unki ise uzun bir onay süreci istiyor.",
      'Bu yüzden ikisinde paylaşım tek dokunuşla yapılır: içeriği açıp **X\'te paylaş** / **TikTok\'ta paylaş**\'a basın; metin panoya kopyalanır.',
    ],
    route: '/sosyal',
    routeLabel: 'Sosyal medya hesapları',
  },

  // Ana ekran ve bildirimler
  {
    id: 'ana-ekran',
    category: 'Ana ekran ve bildirimler',
    q: "iPhone'da Agently'yi uygulama gibi nasıl kullanırım?",
    steps: [
      "Adresi iPhone'da **Safari**'de açın.",
      'Alttaki **Paylaş** simgesine (yukarı ok çıkan kare) dokunun, **Ana Ekrana Ekle** > **Ekle**.',
      'Ana ekrandaki **Agently** simgesinden açın ve bir kez Face ID ile giriş yapın (Safari\'den ayrı açıldığı için).',
      'App Store, SideStore ya da 7 günde bir yenileme gerekmez; güncellemeler kendiliğinden gelir.',
    ],
    route: '/bildirimler',
    routeLabel: 'Ana ekran ve bildirimler',
  },
  {
    id: 'bildirim-gelmiyor',
    category: 'Ana ekran ve bildirimler',
    q: 'Bildirim gelmiyor',
    steps: [
      "iPhone'da bildirimler yalnızca **ana ekrana eklenmiş** Agently'de çalışır (Safari'de çalışmaz).",
      '**Ayarlar > Ana ekran ve bildirimler** > **Bildirimleri aç**, sonra **Deneme bildirimi gönder**.',
      'Deneme gelmiyorsa: iPhone **Ayarlar > Bildirimler > Agently > Bildirimlere İzin Ver** açık olmalı; Odak (Rahatsız Etme) kapalı olmalı.',
      'Hâlâ gelmiyorsa **Bu cihazda kapat**, sonra yeniden **Bildirimleri aç**.',
      'Hangi bildirimlerin geleceğini aynı ekrandaki anahtarlarla seçersiniz.',
    ],
    route: '/bildirimler',
    routeLabel: 'Bildirim ayarları',
  },

  // Veri ve yedek
  {
    id: 'yanlislikla-sildim',
    category: 'Veri ve yedek',
    q: 'Yanlışlıkla bir şey sildim / veriler kayboldu',
    steps: [
      'Sunucu her hafta tüm verilerin (görseller dahil) yedeğini alır ve son 8 haftayı saklar.',
      '**Ayarlar > Yedekleme > Sunucu yedekleri**\'nde silmeden önceki tarihli yedeğe dokunup **Geri yükle**.',
      'Geri yüklemeden önce şimdiki durumun da yedeği alınır ("Geri yüklemeden önce"); yanlış seçerseniz ona dönebilirsiniz.',
      'Silinen görseller sunucuda 70 gün saklanır; geri yüklemede geri gelir.',
      'Büyük bir değişiklikten önce **Şimdi sunucuda yedekle** ile elle yedek alabilirsiniz.',
    ],
    route: '/yedekleme',
    routeLabel: 'Yedekleme',
  },
  {
    id: 'yedek-dosyasi',
    category: 'Veri ve yedek',
    q: 'Yedeği bilgisayarıma almak / başka cihaza taşımak istiyorum',
    steps: [
      '**Ayarlar > Yedekleme > Yedek al ve kaydet**: tüm veriler tek bir ZIP dosyasına iner.',
      'Anahtarların da yedeğe girmesi için **Anahtarları ve bağlantıları da ekle**\'yi açıp bir parola belirleyin (parolayı unutmayın).',
      'Başka cihazda: **Yedekleme > Yedek dosyası seç** > parolayı yazın > **Bu yedeği geri yükle**.',
      'Geri yükleme o cihazdaki verilerin yerine geçer; birleştirmez.',
    ],
    route: '/yedekleme',
    routeLabel: 'Yedekleme',
  },
  {
    id: 'iki-cihaz',
    category: 'Veri ve yedek',
    q: '"İki cihazda da değişiklik var" uyarısı ne demek?',
    steps: [
      'Telefon ve web aynı verileri kullanır; ikisinde aynı anda değişiklik yapılınca hangisinin kalacağı sorulur.',
      'Çoğu zaman **Sunucudakini al** doğru seçimdir (en son başka cihazda çalıştıysanız).',
      'Bu cihazda yaptığınız değişiklikler daha önemliyse **Bu cihazdakini gönder**.',
      'Kararsızsanız önce **Şimdi sunucuda yedekle** ile yedek alın; yanlış seçim geri alınabilir.',
    ],
    route: '/esitleme',
    routeLabel: 'Web ve eşitleme',
  },
  {
    id: 'telefon-bagla',
    category: 'Veri ve yedek',
    q: "Telefondaki uygulamayı web'e nasıl bağlarım?",
    steps: [
      "Web'de **Ayarlar > Web ve eşitleme > Telefon ekle**: tek kullanımlık bir kod çıkar.",
      "Telefonda **Ayarlar > Web ve eşitleme**: web adresini ve kodu yazıp **Bağlan**'a basın.",
      'Hangi verinin kalacağı sorulursa yukarıdaki konuya bakın.',
    ],
    route: '/esitleme',
    routeLabel: 'Web ve eşitleme',
  },

  // Giriş ve güvenlik
  {
    id: 'cihaz-ekle',
    category: 'Giriş ve güvenlik',
    q: 'Bilgisayardan / yeni bir cihazdan nasıl giriş yaparım?',
    steps: [
      'Giriş iki adımlıdır: önce izinli Google hesabınızla (e-posta doğrulaması), sonra Face ID, parmak izi ya da Windows Hello ile (passkey). Parola yoktur.',
      'Yeni cihazda adresi açıp **Giriş yap** > "başka bir cihaz kullan" > telefonla QR kodu okutun.',
      "Girdikten sonra **Ayarlar > Web ve eşitleme > Bu cihazı passkey olarak ekle** ile o cihazı da kaydedin; bir dahaki sefere doğrudan girer.",
      'En az iki cihaz kayıtlı olması önerilir.',
    ],
    route: '/esitleme',
    routeLabel: 'Giriş ve güvenlik',
  },
  {
    id: 'telefon-kayboldu',
    category: 'Giriş ve güvenlik',
    q: 'Telefonum kayboldu / passkey\'li cihazım yanımda değil',
    steps: [
      "Giriş sayfasında **Passkey'li cihazım yanımda değil**'e basın ve kurtarma kodlarınızdan birini yazın.",
      'Her kod bir kez kullanılır. Girdikten sonra yeni cihazı passkey olarak ekleyin.',
      "Kaybolan cihazın oturumunu **Web ve eşitleme > Bağlı cihazlar**'dan **Çıkar** ile kaldırın; passkey'ini de **Passkey'ler** listesinden silin.",
      'Kod azaldıysa **Yeni kurtarma kodları üret** ile yenilerini oluşturup güvenli bir yere yazın.',
    ],
    route: '/esitleme',
    routeLabel: 'Giriş ve güvenlik',
  },
  {
    id: 'guvenlik-uyarisi',
    category: 'Giriş ve güvenlik',
    q: '"Yeni cihazdan giriş" ya da "başarısız deneme" uyarısı geldi',
    steps: [
      'Uygulama yeni bir cihazdan girişte, kurtarma kodu kullanılınca, yeni passkey eklenince, telefon bağlanınca ve art arda başarısız denemelerde bildirim ve e-posta gönderir.',
      'Girişi siz yaptıysanız bir şey yapmanıza gerek yok.',
      "Siz değilseniz: **Ayarlar > Web ve eşitleme**'de tanımadığınız passkey'i silin, **Diğer tüm cihazlardan çıkış yap**'a basın ve **Yeni kurtarma kodları üret** ile kodları yenileyin.",
      'Başarısız denemeler hız sınırıyla zaten durdurulur; giriş için hem izinli Google hesabınız hem de passkey gerekir.',
    ],
    route: '/esitleme',
    routeLabel: 'Güvenlik ve cihazlar',
  },
  {
    id: 'guvenlik',
    category: 'Giriş ve güvenlik',
    q: 'Verilerim güvende mi? Başkası girebilir mi?',
    steps: [
      'Giriş iki kapılıdır: önce yalnızca izin verilen Google hesabınız (Cloudflare Access), sonra kayıtlı cihazınız (passkey) ya da kurtarma kodu.',
      'Yapay zekâ ve sosyal medya anahtarları sunucuda şifreli saklanır; bildirimler şifreli gider.',
      'Uygulamada müşteri kişisel verisi tutulmaz.',
      "Tüm girişler **Web ve eşitleme**'deki güvenlik kaydında görünür; tanımadığınız bir cihaz varsa kaldırın ya da **Diğer tüm cihazlardan çıkış** yapın.",
    ],
    route: '/esitleme',
    routeLabel: 'Güvenlik kaydı',
  },

  // Yapay zekâ
  {
    id: 'ai-anahtar',
    category: 'Yapay zekâ',
    q: 'Yapay zekâ anahtarı nasıl eklenir?',
    steps: [
      '**Ayarlar > Yapay zekâ modelleri**\'ni açın ve bir hizmet seçin (ör. Google Gemini, ücretsiz).',
      "Hizmetin sayfasındaki **Kayıt sayfasını aç** ile anahtar oluşturup kopyalayın, uygulamaya yapıştırıp **Kaydet**'e, sonra **Test et**'e basın.",
      'Anahtar girilmezse yalnızca anahtarsız ücretsiz modeller kullanılır (daha yavaş, daha düşük kalite).',
    ],
    route: '/ayarlar/yapay-zeka',
    routeLabel: 'Yapay zekâ modelleri',
  },
  {
    id: 'ai-kota',
    category: 'Yapay zekâ',
    q: '"Kota doldu" ya da harcama sınırı uyarısı',
    steps: [
      'Ücretsiz modellerin günlük/aylık hakkı dolunca uygulama sıradaki modele geçer; hak yenilenince yeniden kullanılır.',
      'Ücretli modeller yalnızca siz açarsanız kullanılır; aylık TL sınırını Anasayfa > Yapay zekâ kullanımı panelinden belirlersiniz.',
      'Sınıra ulaşınca ücretli modeller durur, ücretsizlerle devam edilir.',
    ],
    route: '/ayarlar/yapay-zeka',
    routeLabel: 'Yapay zekâ modelleri',
  },

  // Sorun giderme
  {
    id: 'genel-sorun',
    category: 'Sorun giderme',
    q: 'Bir şey çalışmıyor, ne yapmalıyım?',
    steps: [
      '**Ayarlar > Durum ve sorun giderme**: uygulama her şeyi kendisi kontrol eder, sorunu ve çözüm düğmesini gösterir.',
      'Sorun sürerse aynı ekranda **Uygulamayı yenile** ile en son sürümü yükleyin.',
      'Yine olmazsa **Durum raporunu kopyala** ile raporu geliştiriciye iletin (raporda anahtar ya da parola yoktur).',
    ],
    route: '/durum',
    routeLabel: 'Durum ve sorun giderme',
  },
  {
    id: 'guncelleme',
    category: 'Sorun giderme',
    q: 'Uygulama nasıl güncellenir?',
    steps: [
      'Web ve ana ekran uygulaması kendiliğinden güncellenir: yeni sürüm bir sonraki açılışta gelir.',
      'Hemen almak için **Durum ve sorun giderme > Uygulamayı yenile**.',
      'Yeni özellik ya da kod değişikliği gerekirse bu geliştirici işidir; günlük kullanım için gerekmez.',
    ],
    route: '/durum',
    routeLabel: 'Durum ve sorun giderme',
  },
  {
    id: 'ucret',
    category: 'Sorun giderme',
    q: 'Sunucu için bir şey ödüyor muyum?',
    steps: [
      "Sunucu Cloudflare'ın ücretsiz planında çalışır (veri tabanı en fazla 500 MB; görseller ve videolar da buna dahil); kullanımı Durum ekranında Depolama satırında görürsünüz.",
      'Sınıra yaklaşırsanız Durum ekranı uyarır; eski videoları silmek yer açar.',
      'Ücret yalnızca sizin açtığınız ücretli yapay zekâ modellerinden doğar.',
    ],
    route: '/durum',
    routeLabel: 'Durum ekranı',
  },
];

/** Arama: soru ve yanıtlarda (Türkçe büyük/küçük harf ve şapka duyarsız). */
export function searchHelp(query: string, topics: HelpTopic[] = HELP_TOPICS): HelpTopic[] {
  const norm = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').replace(/â/g, 'a').replace(/\*\*/g, '');
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return topics;
  return topics.filter((t) => {
    const hay = norm([t.q, t.category, ...t.steps].join(' '));
    return words.every((w) => hay.includes(w));
  });
}
