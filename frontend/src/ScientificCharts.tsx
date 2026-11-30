import { useState } from 'react';
import Figure from './Figure';
import type { Result } from './types';
import { layoutTree } from './treeLayout';
type Props = { result: Result; onSaved: () => void };
export function GeneTree({ result, onSaved }: Props) {
  const [mode, setMode] = useState('length'),
    [selected, setSelected] = useState<string | null>(null),
    [zoom, setZoom] = useState(1);
  const e = result.evolution!;
  const { nodes: all, leaves: leaf, range, lengths, x } = layoutTree(e.tree, mode);
  const labels = all
    .filter((p) => !p.children.length)
    .map((p) => ({ ...p, label: e.taxon_mapping[p.node.name!] || p.node.name || '' }));
  const width = Math.max(1050, ...labels.map((p) => x(p) + p.label.length * 8.5 + 45)),
    height = leaf * 52 + 170;
  const scale = range > 0 ? Number((range / 5).toPrecision(2)) : 0;
  const unit = e.distance_unit || 'p-distance';
  const rootLabel = e.rooted ? `外群定根邻接法（外群：${e.outgroup}）` : '无根邻接法';
  const caption = lengths
    ? `横向为原始 NJ 枝长（${unit}），负枝长保留为向左的边；并非时间尺度。`
    : '仅展示拓扑，横向间距不表示枝长；全零距离时自动使用拓扑展示。';
  return (
    <div className="tree-interactive">
      <Figure
        title="系统发育树"
        caption={
          caption +
          (e.rooted
            ? ` 已按外群 ${e.outgroup} 定根。节点数值为列重抽样 bootstrap 支持率（%）；基因树不等于完整物种树。`
            : ' 左侧锚点仅供绘图，无根树不表示祖先方向。节点数值为列重抽样 bootstrap 支持率（%）；基因树不等于完整物种树。')
        }
        filename={'genesis-nj-' + (lengths ? 'branch-lengths' : 'topology')}
        result={result}
        onSaved={onSaved}
        controls={
          <>
            <select
              aria-label="树图显示方式"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="length">按真实枝长</option>
              <option value="topology">仅拓扑关系</option>
            </select>
            <label className="tree-zoom">
              缩放{' '}
              <input
                aria-label="树图缩放"
                type="range"
                min="1"
                max="2.5"
                step=".25"
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
              />
            </label>
          </>
        }
      >
        {(ref) => (
          <svg
            className="tree-svg"
            style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
            ref={ref}
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={
              lengths
                ? '使用原始枝长的无根 NJ 树，节点标注 bootstrap 支持率'
                : '无根 NJ 树拓扑，节点标注 bootstrap 支持率'
            }
          >
            <rect width={width} height={height} fill="#0b151d" />
            <text
              x="32"
              y="30"
              fill="#8ca8b4"
              fontSize="11.5"
              fontFamily="Consolas, monospace"
              letterSpacing="0.6"
            >
              {rootLabel} · {lengths ? `真实枝长（${unit}）` : '仅拓扑关系'}
            </text>
            <g
              fill="none"
              stroke="#a7c1c8"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {all
                .filter((p) => p.children.length)
                .map((p, i) => {
                  const yMin = Math.min(...p.children.map((c) => c.y)),
                    yMax = Math.max(...p.children.map((c) => c.y));
                  return (
                    <g key={i}>
                      <line x1={x(p)} y1={yMin} x2={x(p)} y2={yMax} />
                      {p.children.map((c, j) => (
                        <line
                          key={j}
                          x1={x(p)}
                          y1={c.y}
                          x2={x(c)}
                          y2={c.y}
                          stroke={c.node.length < 0 ? '#c9a46c' : undefined}
                        >
                          <title>{`枝长 ${c.node.length}`}</title>
                        </line>
                      ))}
                    </g>
                  );
                })}
            </g>
            <g stroke="none">
              {all
                .filter((p) => p.children.length && p.node.support != null)
                .map((p, i) => {
                  const yMin = Math.min(...p.children.map((c) => c.y));
                  return (
                    <text
                      key={i}
                      x={x(p) + 7}
                      y={yMin - 7}
                      fill="#c9a46c"
                      fontSize="11"
                      fontWeight="600"
                      fontFamily="Consolas, monospace"
                    >
                      {p.node.support}
                    </text>
                  );
                })}
            </g>
            {labels.map((p, i) => (
              <g
                key={i}
                role="button"
                tabIndex={0}
                aria-label={`查看树端点 ${p.label}`}
                onClick={() => setSelected(p.label)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelected(p.label);
                  }
                }}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  x={x(p) + 6}
                  y={p.y - 17}
                  width={width - x(p) - 16}
                  height="32"
                  rx="3"
                  fill={selected === p.label ? '#9fd4de1f' : 'transparent'}
                />
                <circle
                  cx={x(p)}
                  cy={p.y}
                  r="3.2"
                  fill={selected === p.label ? '#c9a46c' : '#9fd4de'}
                />
                <text
                  x={x(p) + 14}
                  y={p.y + 4.5}
                  fill={selected === p.label ? '#eef6f8' : '#d2e2e7'}
                  fontSize="13"
                  fontFamily="Consolas, monospace"
                >
                  {p.label}
                </text>
              </g>
            ))}
            {lengths && (
              <g stroke="#8ba7b4" fill="#8ba7b4">
                <path
                  d={`M45 ${height - 88}v-5m0 5h${(scale / range) * 510}v-5`}
                  strokeWidth="1.4"
                  fill="none"
                />
                <text
                  x="45"
                  y={height - 66}
                  stroke="none"
                  fontSize="11"
                  fontFamily="Consolas, monospace"
                >
                  {scale} {unit}
                </text>
              </g>
            )}
            <text
              x="32"
              y={height - 34}
              fill="#76919e"
              fontSize="11"
              fontFamily="Consolas, monospace"
            >
              模型推断 / {e.rooted ? `外群定根（${e.outgroup}）` : '无根树'} · 琥珀色节点数值为
              bootstrap 支持率（%）
            </text>
            {e.negative_branches && (
              <text
                x="32"
                y={height - 14}
                fill="#c9a46c"
                fontSize="10.5"
                fontFamily="Consolas, monospace"
              >
                负枝长保留（琥珀色描边），精确值见 Newick
              </text>
            )}
          </svg>
        )}
      </Figure>
      {selected && (
        <p className="tree-selection" role="status">
          选中端点：<strong>{selected}</strong> · 对应输入序列名称，枝长与其他结果均未改变。
        </p>
      )}
    </div>
  );
}
export function GcChart({ result, onSaved }: Props) {
  const rows = result.records,
    height = rows.length * 45 + 115;
  return (
    <Figure
      title="GC 含量比较"
      caption="由输入序列实际计算；分母为 A+C+G+T，排除 N。全 N 序列不绘制数值条。"
      filename="genesis-gc-profile"
      result={result}
      onSaved={onSaved}
    >
      {(ref) => (
        <svg
          ref={ref}
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 1120 ${height}`}
          role="img"
          aria-label="各序列 GC 百分比柱状图"
        >
          <rect width="1120" height={height} fill="#101922" />
          <text x="25" y="30" fill="#a3bdb5" fontSize="12" fontFamily="monospace">
            GC 含量 / 仅计 A、C、G、T
          </text>
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line
                x1={500 + v * 5}
                y1="50"
                x2={500 + v * 5}
                y2={height - 45}
                stroke="#2b414c"
                strokeWidth=".7"
              />
              <text
                x={500 + v * 5}
                y={height - 22}
                fill="#7b929f"
                fontSize="11"
                textAnchor="middle"
              >
                {v}%
              </text>
            </g>
          ))}
          {rows.map((r, i) => (
            <g key={r.id}>
              <text x="25" y={77 + i * 45} fill="#c9d8dd" fontFamily="monospace" fontSize="12">
                {r.id.length > 55 ? r.id.slice(0, 52) + '…' : r.id}
                <title>{r.id}</title>
              </text>
              {r.gc_percent !== null && (
                <rect
                  x="500"
                  y={60 + i * 45}
                  width={r.gc_percent * 5}
                  height="23"
                  fill="#85c6b3"
                  fillOpacity=".65"
                />
              )}
              <text
                x={r.gc_percent === null ? 510 : 510 + r.gc_percent * 5}
                y={77 + i * 45}
                fill="#a5c6b8"
                fontSize="11"
              >
                {r.gc_percent === null ? '不适用' : r.gc_percent.toFixed(2) + '%'}
              </text>
            </g>
          ))}
        </svg>
      )}
    </Figure>
  );
}
export function DistanceChart({ result, onSaved }: Props) {
  const e = result.evolution!,
    n = e.names.length,
    step = n > 10 ? 40 : 55,
    size = step * n,
    max = Math.max(...e.matrix.flat(), 0),
    width = Math.max(850, size + 450);
  return (
    <Figure
      title="遗传距离热力图"
      caption="颜色按本次矩阵的最大距离缩放；每格为真实 p-distance。数字标签对应下方序列清单，所有配对使用相同的共同有效位点。"
      filename="genesis-distance-heatmap"
      result={result}
      onSaved={onSaved}
    >
      {(ref) => (
        <svg
          ref={ref}
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${width} ${Math.max(size + 130, n * 27 + 100)}`}
          role="img"
          aria-label="真实遗传距离矩阵热力图"
        >
          <rect width="100%" height="100%" fill="#101922" />
          <text x="25" y="30" fill="#a3bdb5" fontFamily="monospace" fontSize="12">
            遗传距离 / 全局完整删除
          </text>
          {e.matrix.map((row, i) => (
            <g key={i}>
              <text x="35" y={89 + i * step} fill="#92a8b0" fontSize="12">
                {i + 1}
              </text>
              <text x={72 + i * step} y="55" fill="#92a8b0" fontSize="12">
                {i + 1}
              </text>
              {row.map((v, j) => (
                <g key={j}>
                  <rect
                    x={55 + j * step}
                    y={65 + i * step}
                    width={step - 2}
                    height={step - 2}
                    fill="#85c6b3"
                    fillOpacity={0.05 + (max ? v / max : 0) * 0.7}
                  />
                  <text
                    x={55 + (j + 0.5) * step}
                    y={65 + (i + 0.56) * step}
                    fill="#d1dfe4"
                    textAnchor="middle"
                    fontSize={n > 10 ? 8 : 11}
                    fontFamily="monospace"
                  >
                    {v.toFixed(3)}
                  </text>
                  <title>{`${e.names[i]} / ${e.names[j]}: ${v}`}</title>
                </g>
              ))}
            </g>
          ))}
          {e.names.map((name, i) => (
            <text
              key={name}
              x={size + 85}
              y={83 + i * 27}
              fill="#b7c9d1"
              fontSize="11"
              fontFamily="monospace"
            >
              {i + 1}. {name.length > 40 ? name.slice(0, 37) + '…' : name}
              <title>{name}</title>
            </text>
          ))}
          <text x="55" y={size + 98} fill="#819ca7" fontSize="11">
            色标范围：0 — {max.toFixed(4)} / {e.valid_sites} 个共同有效位点
          </text>
        </svg>
      )}
    </Figure>
  );
}
export function ConsensusChart({ result, onSaved }: Props) {
  const sim = result.simulation!,
    reference = result.records[0].sequence,
    consensus = sim.consensus;
  const colors = {
    match: '#85c6b3',
    mismatch: '#d5a073',
    unknown: '#344a56',
    reference_unknown: '#9ba9d8',
  };
  return (
    <Figure
      title="模拟共识逐位对照"
      caption="每个细条对应一个实际参考位点。青绿：一致；琥珀：不同；深灰：共识 N；灰紫：参考 N，不能判断准确性。这是 SIMULATION，不是恐龙 DNA。"
      filename="genesis-simulation-consensus"
      result={result}
      onSaved={onSaved}
    >
      {(ref) => (
        <svg
          ref={ref}
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 1100 190"
          role="img"
          aria-label="模拟共识与参考序列逐位对照"
        >
          <rect width="1100" height="190" fill="#101922" />
          <text x="25" y="30" fill="#d5a073" fontFamily="monospace" fontSize="12">
            教学模拟 / 已知来源共识与参考对照
          </text>
          {[...reference].map((b, i) => {
            const type =
              b === 'N'
                ? 'reference_unknown'
                : consensus[i] === 'N'
                  ? 'unknown'
                  : b === consensus[i]
                    ? 'match'
                    : 'mismatch';
            return (
              <rect
                key={i}
                x={30 + (i / reference.length) * 1040}
                y="60"
                width={1040 / reference.length + 0.1}
                height="55"
                fill={colors[type]}
              >
                <title>{`位点 ${i + 1}: ${b} → ${consensus[i]} / ${type}`}</title>
              </rect>
            );
          })}
          <text x="30" y="140" fill="#819ca7" fontSize="11">
            1 bp
          </text>
          <text x="1070" y="140" textAnchor="end" fill="#819ca7" fontSize="11">
            {reference.length} bp
          </text>
          <text x="30" y="170" fill="#819ca7" fontSize="11">
            模拟读段使用已知来源坐标，不是从头组装，也不是未知位置比对
          </text>
        </svg>
      )}
    </Figure>
  );
}
