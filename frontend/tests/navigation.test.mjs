import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResearchHash, pages, labHash, archiveHash } from '../src/navigation.ts';

test('all 5 page hashes and encoded Chinese names remain navigable', () => {
  assert.equal(pages.length, 5);
  for (const page of pages) {
    assert.equal(parseResearchHash('#' + page).page, page);
    assert.equal(parseResearchHash('#' + encodeURIComponent(page)).page, page);
  }
  assert.equal(parseResearchHash('#missing').page, pages[0]);
  assert.equal(parseResearchHash('#%E0%A4%A').page, pages[0]);
  assert.equal(parseResearchHash('').page, pages[0]);
});

test('legacy lab and simulation routes resolve to the unified molecular lab', () => {
  assert.deepEqual(parseResearchHash('#中央研究大厅'), {
    page: '总览',
    jobId: null,
    mode: null,
    archiveTab: null,
  });
  assert.deepEqual(parseResearchHash('#基因实验室'), {
    page: '分子实验',
    jobId: null,
    mode: 'genome',
    archiveTab: null,
  });
  assert.deepEqual(parseResearchHash('#' + encodeURIComponent('演化研究')), {
    page: '分子实验',
    jobId: null,
    mode: 'evolution',
    archiveTab: null,
  });
  assert.deepEqual(parseResearchHash('#虚拟重建'), {
    page: '分子实验',
    jobId: null,
    mode: 'simulation',
    archiveTab: null,
  });
  assert.equal(labHash('evolution'), '#分子实验?mode=evolution');
  assert.deepEqual(parseResearchHash(labHash('simulation')), {
    page: '分子实验',
    jobId: null,
    mode: 'simulation',
    archiveTab: null,
  });
  assert.equal(parseResearchHash('#序列分析').page, '分子实验');
  assert.equal(parseResearchHash('#序列分析?mode=bogus').mode, null);
});

test('archive deep links and legacy workspace routes resolve cleanly', () => {
  const id = '9539bf48-e402-4874-99ef-b25f65fda211';
  assert.deepEqual(parseResearchHash('#' + encodeURIComponent('研究成果') + '?job=' + id), {
    page: '研究档案',
    jobId: id,
    mode: null,
    archiveTab: 'experiments',
  });
  assert.deepEqual(parseResearchHash(archiveHash('experiments', id)), {
    page: '研究档案',
    jobId: id,
    mode: null,
    archiveTab: 'experiments',
  });
  assert.deepEqual(parseResearchHash('#研究工作台'), {
    page: '研究档案',
    jobId: null,
    mode: null,
    archiveTab: 'projects',
  });
  assert.equal(archiveHash('projects'), '#研究档案?tab=projects');
  assert.equal(parseResearchHash('#演化研究?job=' + id).jobId, null);
  assert.equal(parseResearchHash('#研究成果?job=../../bad').jobId, null);
  assert.equal(parseResearchHash('#研究档案').jobId, null);
});
