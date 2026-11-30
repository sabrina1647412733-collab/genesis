import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutTree } from '../src/treeLayout.ts';
const leaf = (name, length) => ({ name, length, children: [] });
test('phylogram preserves true branch length ratios', () => {
  const tree = { name: 'anchor', length: 0, children: [leaf('a', 0.1), leaf('b', 0.3)] };
  const layout = layoutTree(tree, 'length');
  const find = (name) => layout.nodes.find((p) => p.node.name === name);
  const root = layout.x(find('anchor'));
  assert.ok(Math.abs((layout.x(find('b')) - root) / (layout.x(find('a')) - root) - 3) < 1e-12);
  const topology = layoutTree(tree, 'topology');
  assert.equal(topology.x(topology.nodes[0]), topology.x(topology.nodes[1]));
});
test('negative branches are rendered backwards, not clipped or absolutized', () => {
  const layout = layoutTree(
    { name: 'anchor', length: 0, children: [leaf('a', -0.1), leaf('b', 0.3)] },
    'length',
  );
  const [a, b, root] = layout.nodes;
  assert.ok(layout.x(a) < layout.x(root));
  assert.ok(Math.abs((layout.x(b) - layout.x(root)) / (layout.x(root) - layout.x(a)) - 3) < 1e-12);
});
test('zero distance trees fall back to finite topology without fake scale', () => {
  const layout = layoutTree(
    { name: 'anchor', length: 0, children: [leaf('a', 0), leaf('b', 0)] },
    'length',
  );
  assert.equal(layout.lengths, false);
  assert.ok(layout.nodes.every((p) => Number.isFinite(layout.x(p))));
  assert.equal(layout.leaves, 2);
});
