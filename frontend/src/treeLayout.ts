import type { TreeNode } from './types';
export type PositionedNode = {
  node: TreeNode;
  y: number;
  distance: number;
  depth: number;
  children: PositionedNode[];
};
export function layoutTree(tree: TreeNode, mode: string) {
  let leaves = 0;
  const nodes: PositionedNode[] = [];
  function visit(node: TreeNode, distance: number, depth: number): PositionedNode {
    const children = node.children.map((n) => visit(n, distance + n.length, depth + 1));
    const y = children.length
      ? children.reduce((v, c) => v + c.y, 0) / children.length
      : 75 + leaves++ * 48;
    const p = { node, y, distance, depth, children };
    nodes.push(p);
    return p;
  }
  visit(tree, 0, 0);
  const min = Math.min(0, ...nodes.map((p) => p.distance)),
    max = Math.max(0, ...nodes.map((p) => p.distance)),
    range = max - min;
  const lengths = mode === 'length' && range > 0,
    maxDepth = Math.max(...nodes.map((p) => p.depth), 1);
  const x = (p: PositionedNode) =>
    45 + (lengths ? (p.distance - min) / range : p.depth / maxDepth) * 510;
  return { nodes, leaves, range, lengths, x };
}
