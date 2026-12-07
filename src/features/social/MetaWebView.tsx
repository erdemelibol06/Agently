import React from 'react';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';

// Paketin sınıf tipi varsayılan genel parametreyle React 19 tiplerinde "never" oluyor; işlevsel bileşen olarak kullanılır.
const WebView = RNWebView as unknown as React.ComponentType<WebViewProps>;

export interface MetaWebViewProps {
  url: string;
  /** Her adres değişiminde çağrılır; true dönerse o adres açılmaz (giriş dönüşünü yakalamak için). */
  onUrl: (url: string) => boolean | void;
  onLoadingChange?: (loading: boolean) => void;
}

/**
 * Kolay Meta kurulumu için uygulama içi tarayıcı. Facebook oturumu adımlar arasında korunur (çerezler paylaşılır),
 * böylece acente bir kez giriş yapar ve geri kalan sayfalar doğrudan açılır.
 */
export function MetaWebView({ url, onUrl, onLoadingChange }: MetaWebViewProps) {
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
      style={{ flex: 1, backgroundColor: 'transparent' }}
    />
  );
}
