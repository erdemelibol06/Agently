/**
 * Expo hesabı (erdemelibol06) ve proje kimliği yalnızca EAS derlemesinde eklenir (Android APK).
 * Neden: Expo Go verileri (SQLite, görseller) proje kimliğine göre ayrı saklar; kimlik app.json'a girerse
 * iPhone'daki Expo Go uygulamayı yeni bir proje sayıp boş açabilir. Bilgisayardan `npx expo start` ile
 * çalışırken hiçbir şey değişmez.
 * EAS sunucusu derlemede EAS_BUILD=true verir; yerelde eas komutları AGENTLY_EAS=1 ile çalıştırılır.
 */
const EAS = { owner: 'erdemelibol06', projectId: '89195047-2bd3-4d4a-a27a-b567559fd96f' };

module.exports = ({ config }) => {
  if (!process.env.EAS_BUILD && !process.env.AGENTLY_EAS) return config;
  return {
    ...config,
    owner: EAS.owner,
    extra: { ...(config.extra ?? {}), eas: { projectId: EAS.projectId } },
  };
};
