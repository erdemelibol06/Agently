/** "bytes=a-b", "bytes=a-", "bytes=-n" (tek aralık). null: aralık istenmedi; 'bad': karşılanamaz. */
export function parseRange(h: string | null, size: number): { start: number; end: number } | null | 'bad' {
  if (!h) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(h.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start: number;
  let end: number;
  if (m[1] === '') {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(size - 1, Number(m[2]));
  }
  if (!Number.isFinite(start) || start >= size || end < start) return 'bad';
  return { start, end };
}
