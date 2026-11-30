import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from 'esbuild'; // Vite's installed compiler; no browser installation.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sequencePreview } from '../src/sequencePreview.ts';

const compiled = await build({
  stdin: {
    contents:
      "export {default as Results} from './src/Results.tsx'; export {ComparisonChart} from './src/ComparisonResults.tsx'",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
    loader: 'tsx',
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  loader: { '.css': 'empty' },
  jsx: 'automatic',
});
const module = { exports: {} };
vm.runInNewContext(compiled.outputFiles[0].text, {
  module,
  exports: module.exports,
  require: createRequire(import.meta.url),
  console,
  setTimeout,
  URL,
  Blob,
});
const { Results, ComparisonChart } = module.exports;
const record = {
  id: 'UNIT_TEST',
  length: 4,
  gc_percent: 50,
  counts: { A: 1, C: 1, G: 1, T: 1, N: 0 },
  sequence: 'ACGT',
};
const base = {
  records: [record],
  classification: 'USER_DATA',
  created_at: '2026-11-06T00:00:00Z',
  sha256: '0'.repeat(64),
  method: 'Canonical base count',
  version: 'test',
};

test('statistics results render without any evolution object', () => {
  const html = renderToStaticMarkup(React.createElement(Results, { result: base }));
  assert.match(html, /碱基统计/);
  assert.match(html, /50\.00%/);
  assert.doesNotMatch(html, /NaN|Infinity/);
});
test('legacy simulation without read trace remains readable', () => {
  const simulation = {
    classification: 'SIMULATION',
    algorithm: 'known-origin consensus',
    limitations: 'teaching simulation',
    consensus: 'ACGT',
    metrics: {
      fragment_count: 1,
      coverage_fraction: 1,
      accuracy_on_called_sites: 1,
      damage_events: 0,
    },
  };
  const html = renderToStaticMarkup(
    React.createElement(Results, { result: { ...base, simulation } }),
  );
  assert.match(html, /历史实验未记录片段轨迹/);
  assert.match(html, /100.00%/);
  assert.match(html, /逐位共识对照/);
});
test('all-N sequence has no fabricated GC percentage', () => {
  const html = renderToStaticMarkup(
    React.createElement(Results, {
      result: {
        ...base,
        records: [
          {
            ...record,
            sequence: 'NNNN',
            gc_percent: null,
            counts: { A: 0, C: 0, G: 0, T: 0, N: 4 },
          },
        ],
      },
    }),
  );
  assert.match(html, /不适用/);
  assert.doesNotMatch(html, /NaN|Infinity|50.00%/);
});
test('input preview excludes N from GC and flags invalid or duplicate records', () => {
  const p = sequencePreview('\uFEFF>sample\nacgtnn\n>sample\nXYZ\n');
  assert.equal(p.records[0].gc, 50);
  assert.equal(p.records[0].unknown, 2);
  assert.ok(p.issues.some((x) => x.includes('重复标题')));
  assert.ok(p.issues.some((x) => x.includes('以外的字符')));
  assert.equal(sequencePreview('>unknown\nNNNN').records[0].gc, null);
  assert.ok(sequencePreview('ACGT').issues.length);
});

test('comparison chart renders supplied means and missing metrics without fabricated bars', () => {
  const comparison = {
    summary: {
      groups: [
        { index: 0, metrics: { accuracy_on_called_sites: { n: 3, mean: 0.75, sample_sd: 0.05 } } },
        { index: 1, metrics: { accuracy_on_called_sites: { n: 0, mean: null, sample_sd: null } } },
      ],
    },
  };
  const html = renderToStaticMarkup(
    React.createElement(ComparisonChart, { comparison, metric: 'accuracy_on_called_sites' }),
  );
  assert.match(html, /75.00%/);
  assert.match(html, /不适用/);
  assert.match(html, /n = 3/);
  assert.match(html, /n = 0/);
  assert.doesNotMatch(html, /NaN|Infinity|100.00%/);
});
