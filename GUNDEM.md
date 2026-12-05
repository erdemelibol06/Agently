# Gündem bildirimi kurulumu

Agently, Türkiye'de öne çıkan konuları (ör. "Fenerbahçe Şampiyonlar Ligi'nde kazandı", "bugün milli maç var") **Stüdyo > Gündem** ekranında gösterir. Bir konuya **İçerik hazırla** deyince bugün için 3 görsel ve paylaşım metni hazırlanıp Havuz'a eklenir, sonra her zamanki gibi onaylayıp paylaşırsınız.

Uygulama kapalıyken de bildirim gelmesi için GitHub üzerinde **ücretsiz** bir zamanlanmış görev kullanılır (`.github/workflows/gundem.yml`). Görev saatte bir Google'ın Türkiye gündem listesini kontrol eder ve yeni öne çıkan bir konu varsa telefonlara bildirim gönderir.

- Gece 23.00–08.00 arası bildirim gönderilmez.
- Siyaset, ölüm, suç ve bahis içeren konular bildirilmez. Uygulamada "hassas" olarak işaretlenir ve gizli tutulur.
- Bir kontrolde en fazla 3 bildirim gönderilir. Aynı konu 3 gün boyunca tekrar bildirilmez.
- Müşteri verisi kullanılmaz. Sunucuya yalnızca telefonların bildirim kimliği verilir.

## 1. Uygulamayı Expo hesabına bağlayın (bir kez)

Bildirim kimliği alabilmek için uygulamanın bir Expo projesine bağlı olması gerekir. Ücretsiz Expo hesabı yeterlidir; TestFlight için de aynı adım gerekiyor (TESTFLIGHT.md).

```bash
npx eas-cli login
npx eas-cli init
```

`eas init`, `app.json` dosyasına `extra.eas.projectId` ekler. Bu değişikliği GitHub'a gönderin.

## 2. Telefonun bildirim kimliğini kopyalayın

1. Uygulamada **Stüdyo > Gündem** ekranını açın.
2. En alttaki **Bildirim kimliğini kopyala** düğmesine basın. Bildirim izni isterse verin.

Kimlik `ExponentPushToken[...]` biçimindedir.

## 3. Kimliği GitHub'a ekleyin

1. GitHub'da depoyu açın: **Settings > Secrets and variables > Actions > New repository secret**.
2. Ad olarak `EXPO_PUSH_TOKENS` girin.
3. Değer olarak kopyaladığınız kimliği yapıştırın.

Birden fazla telefon (ör. arkadaş acenteler) için kimlikleri virgülle ayırın.

## 4. Deneyin

1. **Actions** sekmesinde **Gündem bildirimi > Run workflow** ile görevi elle çalıştırın.
2. Kayıtta "… bildirim gönderildi" yazısını görürseniz kurulum tamamdır.

Bundan sonra görev saatte bir kendiliğinden çalışır. GitHub zamanlanmış görevleri bazen birkaç dakika gecikmeli başlatabilir.

## Maliyet

Özel (private) depolarda GitHub her ay 2.000 dakika ücretsiz çalışma süresi verir. Bu görev ayda yaklaşık 720 dakika kullanır. Expo bildirim servisi ve Google gündem listesi ücretsizdir.

## Kapatmak

**Actions > Gündem bildirimi > … > Disable workflow** ile görevi durdurabilirsiniz.
