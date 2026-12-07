import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { linkedinCommentary, linkedinErrorText, linkedinVersion } from '../src/lib/social/linkedin';

describe('linkedin', () => {
  it('ayrılmış karakterler kaçırılır, etiketler hashtag olur', () => {
    assert.equal(linkedinCommentary('Deprem (DASK) hazırlığı!\n\n#DASK #Deprem_Haftası'), 'Deprem \\(DASK\\) hazırlığı!\n\n{hashtag|\\#|DASK} {hashtag|\\#|Deprem\\_Haftası}');
    assert.equal(linkedinCommentary('Bize ulaşın: info@acente.com'), 'Bize ulaşın: info\\@acente.com');
    assert.equal(linkedinCommentary('No#1 ve # tek'), 'No\\#1 ve \\# tek');
  });

  it('sürüm', () => {
    assert.equal(linkedinVersion(new Date(2026, 11, 7), 1), '202611');
    assert.equal(linkedinVersion(new Date(2026, 0, 15), 2), '202511');
  });

  it('hata metni', () => {
    assert.match(linkedinErrorText(401, null), /süresi dolmuş/);
    assert.match(linkedinErrorText(500, { message: 'x' }), /kod 500\): x/);
  });
});
