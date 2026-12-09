// Web sürümü: expo-sqlite tarayıcıda wa-sqlite (wasm) kullanır; geliştirme sunucusu SharedArrayBuffer için gereken başlıkları verir.
// Telefon derlemesini etkilemez.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');
config.server = config.server || {};
config.server.enhanceMiddleware = (mw) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return mw(req, res, next);
};
module.exports = config;
