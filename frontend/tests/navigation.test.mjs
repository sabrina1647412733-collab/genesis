import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseResearchHash,pages} from '../src/navigation.ts';

test('all existing page hashes and encoded Chinese names remain navigable',()=>{
 for(const page of pages){
  assert.equal(parseResearchHash('#'+page).page,page);
  assert.equal(parseResearchHash('#'+encodeURIComponent(page)).page,page);
 }
 assert.equal(parseResearchHash('#missing').page,pages[0]);
 assert.equal(parseResearchHash('#%E0%A4%A').page,pages[0]);
});

test('a recent experiment deep link reopens its persisted job on the archive route',()=>{
 const id='9539bf48-e402-4874-99ef-b25f65fda211';
 assert.deepEqual(parseResearchHash('#'+encodeURIComponent('研究成果')+'?job='+id),{page:'研究成果',jobId:id});
 assert.equal(parseResearchHash('#演化研究?job='+id).jobId,null);
 assert.equal(parseResearchHash('#研究成果?job=../../bad').jobId,null);
 assert.equal(parseResearchHash('#研究成果').jobId,null);
});
