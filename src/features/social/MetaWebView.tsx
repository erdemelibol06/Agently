import React from 'react';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';

// Paketin sınıf tipi varsayılan genel parametreyle React 19 tiplerinde "never" oluyor; işlevsel bileşen olarak kullanılır.
const WebView = RNWebView as unknown as React.ComponentType<WebViewProps>;

export interface MetaWebViewProps {
  url: string;
  /** Her adres değişiminde çağrılır; true dönerse o adres açılmaz (giriş dönüşünü yakalamak için). */
  onUrl: (url: string) => boolean | void;
  onLoadingChange?: (loading: boolean) => void;
  /** Sayfa yüklenince görünen yazının başı (hata sayfalarını tanımak için). */
  onPageText?: (text: string) => void;
}

/**
 * Kolay Meta kurulumu için uygulama içi tarayıcı. Facebook oturumu adımlar arasında korunur (çerezler paylaşılır),
 * böylece acente bir kez giriş yapar ve geri kalan sayfalar doğrudan açılır.
 */
// Sayfa yüklenince görünen yazının ilk 600 karakterini uygulamaya bildirir.
// Sayfa içi pencereler (ör. oturum doğrulama) sonradan açıldığı için yazı değiştikçe yeniden bildirilir.
const READ_TEXT = `(function(){var last='';function send(){try{var t=String(document.body&&document.body.innerText||'');var s=t.slice(0,600)+' '+(/Verify your session|Create an app/i.test(t)?(t.match(/Verify your session[^]{0,40}|Create an app/ig)||[]).join(' '):'');if(s!==last){last=s;window.ReactNativeWebView.postMessage(s);}}catch(e){}}setTimeout(send,600);setInterval(send,1500);})();true;`;

export function MetaWebView({ url, onUrl, onLoadingChange, onPageText }: MetaWebViewProps) {
  return (
    <WebView
      source={{ uri: url }}
      sharedCookiesEnabled
      thirdPartyCookiesEnabled
      javaScriptCanOpenWindowsAutomatically={false}
      setSupportMultipleWindows={false}
      allowsBackForwardNavigationGestures
      onShouldStartLoadWithRequest={(req) => onUrl(req.url) !== true}
      onNavigationStateChange={(nav) => {
        onUrl(nav.url);
      }}
      onLoadStart={() => onLoadingChange?.(true)}
      onLoadEnd={() => onLoadingChange?.(false)}
      injectedJavaScript={READ_TEXT}
      onMessage={(e) => onPageText?.(e.nativeEvent.data)}
      style={{ flex: 1, backgroundColor: 'transparent' }}
    />
  );
}
