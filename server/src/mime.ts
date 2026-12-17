/** Düz metin UTF-8 e-posta (MIME) oluşturur. */
const enc = new TextEncoder();
function b64(text: string): string {
  let s = '';
  for (const b of enc.encode(text)) s += String.fromCharCode(b);
  return btoa(s);
}

/** RFC 2047: ASCII dışı başlıklar UTF-8 kodlu kelimelere bölünür (karakter ortadan kesilmez). */
export function encodeHeader(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  const words: string[] = [];
  let chunk = '';
  for (const ch of value) {
    if (enc.encode(chunk + ch).length > 45) {
      words.push(`=?UTF-8?B?${b64(chunk)}?=`);
      chunk = '';
    }
    chunk += ch;
  }
  if (chunk) words.push(`=?UTF-8?B?${b64(chunk)}?=`);
  return words.join('\r\n ');
}

const ADDRESS = /^[^\s<>@,;"]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function buildMime(m: { from: string; to: string; subject: string; text: string }, date: Date, id: string): string {
  if (!ADDRESS.test(m.from) || !ADDRESS.test(m.to)) throw new Error('invalid mail address');
  const body = (b64(m.text).match(/.{1,76}/g) ?? []).join('\r\n');
  return [
    `From: Agently <${m.from}>`,
    `To: <${m.to}>`,
    `Subject: ${encodeHeader(m.subject)}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: <${id}@${m.from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
    '',
  ].join('\r\n');
}

