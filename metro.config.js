// Web sürümü: expo-sqlite tarayıcıda wa-sqlite (wasm) kullanır; geliştirme sunucusu SharedArrayBuffer için gereken başlıkları verir.
// Telefon derlemesini etkilemez.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');
// Sunucu klasörü (Cloudflare Worker, kendi node_modules'u ve web çıktısı) uygulama paketine girmez.
const path = require('path');
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const serverDir = path.join(__dirname, 'server').split(/[/\\]/).map(esc).join('[/\\\\]');
config.resolver.blockList = [new RegExp(`^${serverDir}[/\\\\].*`)];
config.server = config.server || {};
config.server.enhanceMiddleware = (mw) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return mw(req, res, next);
};
module.exports = config;
