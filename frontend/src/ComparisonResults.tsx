import { useRef, useState } from 'react';
import { api } from './api';
import Results from './Results';
import type { Result } from './types';
export type Condition = {
  coverage: number;
  fragment_length: number;
  damage_rate: number;
  error_rate: number;
};
type Metric = {
  n: number;
  mean: number | null;
  sample_sd: number | null;
  min: number | null;
  max: number | null;
};
export type Comparison = {
  id: string;
  project_id: string | null;
  status: string;
  created_at: string;
  error: string | null;
  artifacts?: { id: string; filename: string }[];
  parameters: { conditions: Condition[]; repeats: number; base_seed: number };
  summary: null | {
    classification: string;
    reference: { label: string; sha256: string; evidence_type: string };
    aggregation: string;
    explanations: string[];
    groups: {
      index: number;
      parameters: Condition;
      metrics: Record<string, Metric>;
      runs: {
        job_id: string;
        seed: number;
        duration_seconds: number;
        metrics: Record<string, number | null>;
      }[];
    }[];
  };
  runs: {
    id: string;
    status: string;
    parameters: { seed: number };
    comparison_condition: number;
    comparison_repeat: number;
  }[];
};
const METRICS: Record<string, string> = {
  correct_fraction_all_sites: '全参考位点正确比例',
  accuracy_on_called_sites: '已调用位点准确率',
  coverage_fraction: '有效碱基覆盖比例',
  read_coverage_fraction: '读段覆盖比例',
};
const pct = (v: number | null) => (v === null ? '不适用' : (v * 100).toFixed(2) + '%');
export function ComparisonChart({
  comparison,
  metric,
  svgRef,
}: {
  comparison: Comparison;
  metric: string;
  svgRef?: React.Ref<SVGSVGElement>;
}) {
  const groups = comparison.summary?.groups || [];
  const values = groups.map((g) => g.metrics[metric]);
  const low = Math.min(
    0,
    ...values.filter((m) => m.mean !== null).map((m) => m.mean! - (m.sample_sd || 0)),
  );
  const high = Math.max(
    1,
    ...values.filter((m) => m.mean !== null).map((m) => m.mean! + (m.sample_sd || 0)),
  );
  const y = (v: number) => 250 - ((v - low) / (high - low)) * 205;
  const x = (i: number) => 100 + ((i + 0.5) * 540) / Math.max(1, groups.length);
  return (
    <svg
      ref={svgRef}
      viewBox="0 0 700 325"
      role="img"
      aria-label={METRICS[metric] + '，均值与样本标准差'}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="700" height="325" fill="#101922" />
      <text x="40" y="25" fill="#d5e5e8" fontSize="14">
        {METRICS[metric]} / 均值 ± 样本标准差
      </text>
      {[low, (low + high) / 2, high].map((v, i) => (
        <g key={i}>
          <path d={`M90 ${y(v)}H660`} stroke="#344750" strokeWidth="1" />
          <text x="80" y={y(v) + 4} fill="#91a9b2" fontSize="12" textAnchor="end">
            {(v * 100).toFixed(1)}%
          </text>
        </g>
      ))}
      {groups.map((g, i) => {
        const m = g.metrics[metric];
        return (
          <g key={g.index}>
            {m.mean === null ? (
              <text x={x(i)} y="150" textAnchor="middle" fill="#b9a180">
                不适用
              </text>
            ) : (
              <>
                <rect
                  x={x(i) - 23}
                  y={y(m.mean)}
                  width="46"
                  height={Math.max(0, y(0) - y(m.mean))}
                  fill="#9bc9cf"
                  fillOpacity=".7"
                />
                {m.sample_sd !== null && (
                  <path
                    d={`M${x(i)} ${y(m.mean - m.sample_sd)}V${y(m.mean + m.sample_sd)}M${x(i) - 9} ${y(m.mean - m.sample_sd)}h18M${x(i) - 9} ${y(m.mean + m.sample_sd)}h18`}
                    fill="none"
                    stroke="#d9bb8c"
                    strokeWidth="2"
                  />
                )}
                <text
                  x={x(i)}
                  y={y(m.mean + (m.sample_sd || 0)) - 8}
                  textAnchor="middle"
                  fontSize="12"
                  fill="#e1edef"
                >
                  {pct(m.mean)}
                </text>
              </>
            )}
            <text x={x(i)} y="280" textAnchor="middle" fontSize="13" fill="#d6e1e4">
              条件 {i + 1}
            </text>
            <text x={x(i)} y="303" textAnchor="middle" fontSize="11" fill="#91a9b2">
              n = {m.n}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
export default function ComparisonResults({ comparison }: { comparison: Comparison }) {
  const [metric, setMetric] = useState('correct_fraction_all_sites'),
    [run, setRun] = useState<Result | null>(null),
    [error, setError] = useState('');
  const ref = useRef<SVGSVGElement>(null);
  const summary = comparison.summary;
  function svg() {
    if (!ref.current) return;
    const node = ref.current.cloneNode(true) as SVGSVGElement;
    const metadata = document.createElementNS('http://www.w3.org/2000/svg', 'metadata');
    metadata.textContent = JSON.stringify({
      comparison_id: comparison.id,
      reference: summary?.reference,
      metric,
      aggregation: summary?.aggregation,
    });
    node.prepend(metadata);
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(node)], { type: 'image/svg+xml' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'genesis-comparison-' + comparison.id + '.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function open(id: string) {
    setError('');
    try {
      setRun((await api('/api/jobs/' + id)).result);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="comparison-results">
      <div className="panel-title">
        <div>
          <span className="evidence-label simulation">教学模拟 / 对比实验</span>
          <h2>多条件实验 · {comparison.status}</h2>
        </div>
        <code>{comparison.id.slice(0, 8)}</code>
      </div>
      <p className="micro-note">
        {summary?.reference.label || '参考信息保存在各子任务中'} · {comparison.runs.length} 次运行 ·
        基准种子 {comparison.parameters.base_seed}
      </p>
      {comparison.error && <p className="error">{comparison.error}</p>}

      {summary && (
        <>
          <div className="comparison-controls">
            <label>
              统计指标
              <select
                aria-label="对比统计指标"
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
              >
                {Object.entries(METRICS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={svg}>导出实际图表 SVG ↓</button>
          </div>
          <div className="figure-canvas">
            <ComparisonChart comparison={comparison} metric={metric} svgRef={ref} />
          </div>
          <p className="figure-caption">
            柱为实际重复实验的算术均值，琥珀色误差棒为样本标准差（n−1）；n&lt;2
            不绘制误差棒。「不适用」不参与均值，n
            为该指标有效次数。准确率须结合全参考位点正确比例，避免忽略未调用位点。
          </p>
          {!!comparison.artifacts?.length && (
            <details className="studio-advanced comparison-exports">
              <summary>下载本批次成果文件</summary>
              <div className="actions">
                {comparison.artifacts.map((a) => (
                  <a key={a.id} className="artifact-link" href={`/api/artifacts/${a.id}/download`}>
                    {a.filename} ↓
                  </a>
                ))}
              </div>
            </details>
          )}
          <details className="workspace-details comparison-statistics">
            <summary>条件参数与完整统计表</summary>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>条件</th>
                    <th>覆盖度</th>
                    <th>片段 bp</th>
                    <th>损伤率</th>
                    <th>错误率</th>
                    <th>均值</th>
                    <th>样本 SD（百分点）</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.groups.map((g) => (
                    <tr key={g.index}>
                      <td>{g.index + 1}</td>
                      <td>{g.parameters.coverage} ×</td>
                      <td>{g.parameters.fragment_length}</td>
                      <td>{pct(g.parameters.damage_rate)}</td>
                      <td>{pct(g.parameters.error_rate)}</td>
                      <td>{pct(g.metrics[metric].mean)}</td>
                      <td>
                        {g.metrics[metric].sample_sd === null
                          ? '重复不足'
                          : (g.metrics[metric].sample_sd! * 100).toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <section className="comparison-explanation">
            <h3>自动实验说明 / 基于实际结果</h3>
            {summary.explanations.slice(summary.groups.length).map((text, i) => (
              <p key={i}>{text}</p>
            ))}
            <details>
              <summary>逐组结果说明</summary>
              {summary.explanations.slice(0, summary.groups.length).map((text, i) => (
                <p key={i}>{text}</p>
              ))}
            </details>
            <p className="micro-note">
              汇总 JSON、CSV、Markdown
              已保存在本批次第一个子任务的成果文件中；各次模拟仍可独立打开。
            </p>
          </section>
        </>
      )}
      <details className="workspace-details">
        <summary>逐次实验、真实种子与运行状态</summary>
        {comparison.runs.map((j) => (
          <div className="comparison-run" key={j.id}>
            <span>
              条件 {j.comparison_condition + 1} / 重复 {j.comparison_repeat + 1} · seed{' '}
              {j.parameters.seed} · {j.status}
            </span>
            <button disabled={j.status !== 'completed'} onClick={() => open(j.id)}>
              打开单次结果
            </button>
          </div>
        ))}
      </details>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {run && (
        <>
          <button onClick={() => setRun(null)}>收起单次结果</button>
          <Results result={run} />
        </>
      )}
    </section>
  );
}
