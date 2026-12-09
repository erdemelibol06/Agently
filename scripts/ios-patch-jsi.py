"""GitHub'daki Xcode 26.3 (Swift 6.2) derleyicisi expo-modules-jsi'de tek bir yerde
"sending 'slot' risks causing data races" hatası veriyor (daha yeni derleyicide yok).
İşaretçiyi @unchecked Sendable bir kutuyla taşıyarak aynı kodu derlenir hâle getirir; davranış aynı.
Yalnızca iPhone IPA görevinde (ios-ipa.yml) çalışır."""
import pathlib, sys

p = pathlib.Path('node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift')
s = p.read_text()
if '_AgentlySendablePointer' in s:
    print('zaten yamalı'); sys.exit(0)
a = '    nonisolated(unsafe) let slot = buffer.baseAddress!\n'
b = '        try encode(JavaScriptValue.Slot(slot), runtime)\n'
if s.count(a) != 1 or s.count(b) != 1:
    print('beklenen satırlar bulunamadı; yama atlandı', s.count(a), s.count(b)); sys.exit(0)
s = s.replace(a, a + '    let slotBox = _AgentlySendablePointer(pointer: slot)\n')
s = s.replace(b, '        try encode(JavaScriptValue.Slot(slotBox.pointer), runtime)\n')
s += '\nprivate struct _AgentlySendablePointer: @unchecked Sendable {\n  let pointer: UnsafeMutablePointer<facebook.jsi.Value>\n}\n'
p.write_text(s)
print('expo-modules-jsi yamalandı')
