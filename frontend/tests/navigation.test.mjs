import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResearchHash, pages, labHash } from '../src/navigation.ts';

test('all page hashes and encoded Chinese names remain navigable', () => {
  for (const page of pages) {
    assert.equal(parseResearchHash('#' + page).page, page);
    assert.equal(parseResearchHash('#' + encodeURIComponent(page)).page, page);
  }
  assert.equal(parseResearchHash('#missing').page, pages[0]);
  assert.equal(parseResearchHash('#%E0%A4%A').page, pages[0]);
  assert.equal(parseResearchHash('').page, pages[0]);
});

test('legacy lab routes still resolve to the merged sequence workspace', () => {
  assert.deepEqual(parseResearchHash('#基因实验室'), {
    page: '序列分析',
    jobId: null,
    mode: 'genome',
  });
  assert.deepEqual(parseResearchHash('#' + encodeURIComponent('演化研究')), {
    page: '序列分析',
    jobId: null,
    mode: 'evolution',
  });
  assert.equal(labHash('evolution'), '#序列分析?mode=evolution');
  assert.deepEqual(parseResearchHash(labHash('genome')), {
    page: '序列分析',
    jobId: null,
    mode: 'genome',
  });
  assert.equal(parseResearchHash('#序列分析').mode, null);
  assert.equal(parseResearchHash('#序列分析?mode=bogus').mode, null);
});

test('a recent experiment deep link reopens its persisted job on the archive route', () => {
  const id = '9539bf48-e402-4874-99ef-b25f65fda211';
  assert.deepEqual(parseResearchHash('#' + encodeURIComponent('研究成果') + '?job=' + id), {
    page: '研究成果',
    jobId: id,
    mode: null,
  });
  assert.equal(parseResearchHash('#演化研究?job=' + id).jobId, null);
  assert.equal(parseResearchHash('#研究成果?job=../../bad').jobId, null);
  assert.equal(parseResearchHash('#研究成果').jobId, null);
});
