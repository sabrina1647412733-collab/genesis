import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { GeneTree, GcChart, DistanceChart, ConsensusChart } from './ScientificCharts';
import ReportTools from './ReportTools';
import SavedFiles from './SavedFiles';
import type { Result } from './types';
import './styles/results.css';

export function download(text: string, name: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const metricNames: Record<string, string> = {
  fragment_count: '模拟片段数',
  reference_length: '参考长度 / bp',
  covered_sites: '有效观测位点',
  coverage_fraction: '有效观测覆盖率',
  callable_sites: '共识 A/C/G/T 位点',
  evaluated_sites: '可评估真值位点',
  reference_unknown_sites: '参考 N 位点',
  read_covered_sites: '片段覆盖位点',
  read_coverage_fraction: '片段覆盖率',
  accuracy_on_called_sites: '可评估位点准确率',
  correct_fraction_all_sites: '全部参考位点正确占比',
  damage_events: '模拟损伤事件',
  error_events: '模拟替换事件',
};
// 后端返回的证据分类是英文枚举值，这里统一翻成中文再加到界面上（不改历史数据）
const shortName = (n: string) => {
  const parts = String(n)
    .split(/[\s_]+/)
    .filter(Boolean);
  if (parts[0] && /^[A-Z]{1,4}_?\d/.test(parts[0])) return parts[0].replace(/_$/, '');
  const g = parts.find((p) => /^[A-Z][a-z]+$/.test(p));
  return g ? `${g}` : String(n).slice(0, 14);
};
const classificationLabel = (raw: string) => {
  const text = String(raw || '').toUpperCase();
  if (text.includes('SIMULATION')) return '教学模拟 · 已知来源重建';
  if (text.includes('REAL DATA') && text.includes('MODEL')) return '真实参考数据 · 模型推断';
  if (text.includes('REAL DATA')) return '真实参考数据';
  if (text.includes('MODEL INFERENCE')) return '模型推断 · 用户提供序列';
  if (text.includes('USER PROVIDED')) return '用户提供序列 · 来源未核验';
  return raw || '实验记录';
};
const cell = (value: unknown) => {
  let s = String(value);
  if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
};
const SimulationScene = lazy(() => import('./SimulationScene'));
type View = 'tree' | 'compare' | 'method' | 'stats' | 'gc';

const shortVersion = (text: string | undefined) => {
  if (!text) return '—';
  const match = String(text).match(/v?\d+\.\d+(?:\.\d+)?/);
  return match ? match[0] : String(text).split('\n')[0].slice(0, 40);
};

export default function Results({ result }: { result: Result }) {
  const [revision, setRevision] = useState(0);
  const exportRef = useRef<HTMLDetailsElement>(null);
  const [simulationView, setSimulationView] = useState<'compare' | '3d'>('compare');
  const [view, setView] = useState<View>(result.evolution ? 'tree' : 'stats');
  useEffect(() => {
    setView(result.evolution ? 'tree' : 'stats');
  }, [result]);
  const e = result.evolution;
  const csv =
    '\uFEFF' +
    [
      'sequence,length,gc_percent,A,C,G,T,N',
      ...result.records.map((r) =>
        [
          cell(r.id),
          r.length,
          r.gc_percent ?? '',
          ...['A', 'C', 'G', 'T', 'N'].map((b) => r.counts[b]),
        ].join(','),
      ),
    ].join('\n');
  const save = () => setRevision((n) => n + 1);

  const recordsTable = (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>序列 / SOURCE</th>
            <th>长度 bp</th>
            <th>GC %</th>
            <th>A / C / G / T</th>
            <th>N</th>
            <th>线粒体 ORF 质控（Table 2）</th>
          </tr>
        </thead>
        <tbody>
          {result.records.map((r) => (
            <tr key={r.id}>
              <td>{r.id}</td>
              <td>{r.length}</td>
              <td>{r.gc_percent != null ? r.gc_percent.toFixed(2) + '%' : '不适用'}</td>
              <td>{['A', 'C', 'G', 'T'].map((b) => r.counts[b]).join(' / ')}</td>
              <td>{r.counts.N}</td>
              <td>
                {r.orf_qc ? (
                  <span
                    className={`orf-badge ${r.orf_qc.status}`}
                    title={`${r.orf_qc.genetic_code} · ${r.orf_qc.note}`}
                  >
                    {r.orf_qc.status === 'pass'
                      ? `+${r.orf_qc.best_frame} 框 · ${r.orf_qc.aa_length} aa · 0 终止`
                      : r.orf_qc.status === 'warning'
                        ? `疑似 NUMTs · ${r.orf_qc.internal_stops} 处终止`
                        : '序列过短'}
                  </span>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  const gcBlock = (
    <>
      <GcChart result={result} onSaved={save} />
      <p className="result-note">
        GC 分母为 A+C+G+T，N 单独计数。输入哈希：<code>{result.sha256}</code>
      </p>
    </>
  );
  const sourcesBlock = result.sources && (
    <section className="result-section">
      <h3>数据来源 / NCBI RefSeq</h3>
      {result.sources.records.map((s) => (
        <p key={s.id}>
          <a href={s.source} target="_blank" rel="noreferrer">
            {s.accession} ↗
          </a>{' '}
          · {s.organism} · {s.gene} · {s.length} bp
        </p>
      ))}
      <p className="result-note">
        依据数据库注释提取；原始 GenBank 记录及提取位置保存在项目 data 目录和实验来源清单。
      </p>
    </section>
  );
  const warnings = result.warnings?.map((w) => (
    <p className="amber" key={w}>
      {w}
    </p>
  ));

  const treeView = e && (
    <>
      <div className="metrics">
        <div>
          比对长度<strong>{e!.alignment_length} bp</strong>
        </div>
        <div>
          共同有效位点<strong>{e!.valid_sites}</strong>
        </div>
        <div>
          保守 / 变异
          <strong>
            {e!.conserved_sites} / {e!.variable_sites}
          </strong>
        </div>
        <div>
          进化模型 / Ts:Tv
          <strong>
            {(e!.distance_model || 'p-distance').toUpperCase()}
            {e!.ts_tv_ratio != null ? ` · ${e!.ts_tv_ratio.toFixed(2)}` : ''}
          </strong>
        </div>
        <div>
          树形定根
          <strong>{e!.rooted ? '外群定根' : '无根树'}</strong>
        </div>
      </div>
      <GeneTree result={result} onSaved={save} />
    </>
  );

  const compareView = e && (
    <>
      <DistanceChart result={result} onSaved={save} />
      <section className="result-section">
        <h3>遗传距离 / {e!.distance_unit || 'p-distance'}</h3>
        <p className="result-note">
          全局完整删除：含 N 或缺口的列从所有序列共同排除，所有距离使用同一组位点。
        </p>
        <div className="scroll">
          <table className="matrix">
            <thead>
              <tr>
                <th>序列</th>
                {e!.names.map((n, i) => (
                  <th key={i} title={n}>
                    {shortName(n)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {e!.matrix.map((row, i) => (
                <tr key={i}>
                  <th title={e!.names[i]}>{shortName(e!.names[i])}</th>
                  {row.map((v, j) => (
                    <td key={j} style={{ background: `rgba(133,198,179,${v * 0.9 + 0.03})` }}>
                      {v.toFixed(4)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="result-section">
        <h3>比对位点浏览器</h3>
        <p className="result-note">
          青绿为共同保守位点；琥珀为变异或含缺失的列。横向滚动查看全部位点。
        </p>
        <div className="alignment">
          {e!.aligned_sequences.map((s, i) => (
            <div key={i}>
              <b>{i + 1}</b>
              {[...s].map((b, k) => (
                <span
                  className={
                    e!.aligned_sequences.every((t) => t[k] === s[k]) && 'ACGT'.includes(b)
                      ? 'conserved'
                      : 'variable'
                  }
                  key={k}
                  title={`序列 ${i + 1} / 位点 ${k + 1}`}
                >
                  {b}
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>
    </>
  );

  const methodView = (
    <>
      {e && (
        <section className="result-section">
          <h3>方法与参数</h3>
          <dl className="method-table">
            <div>
              <dt>多序列比对</dt>
              <dd title={e.mafft_version}>MAFFT {shortVersion(e.mafft_version)}</dd>
            </div>
            <div>
              <dt>距离模型</dt>
              <dd>{e.model}</dd>
            </div>
            <div>
              <dt>缺失处理</dt>
              <dd>{e.missing_policy}</dd>
            </div>
            <div>
              <dt>建树方法</dt>
              <dd>{e.tree_method}</dd>
            </div>
            <div>
              <dt>比对长度 / 有效位点</dt>
              <dd>
                {e.alignment_length} bp / {e.valid_sites}
              </dd>
            </div>
            <div>
              <dt>保守 / 变异 / 排除</dt>
              <dd>
                {e.conserved_sites} / {e.variable_sites} / {e.excluded_sites}
              </dd>
            </div>
          </dl>
          <p className="result-note">
            MAFFT 比对 → p-distance → 无根邻接法（NJ），未做替换饱和校正与 bootstrap
            支持度评估。单基因树不等于完整物种树；无外群时不推断演化方向。
          </p>
        </section>
      )}
      <section className="result-section">
        <h3>序列统计</h3>
        {recordsTable}
      </section>
      {e && (
        <section className="result-section">
          <h3>碱基组成</h3>
          {gcBlock}
        </section>
      )}
      {sourcesBlock}
      {warnings}
    </>
  );

  const statsView = (
    <>
      <div className="result-tabs" aria-label="序列统计视图">
        {(
          [
            ['gc', 'GC 图表'],
            ['stats', '碱基统计'],
            ['method', '方法与来源'],
          ] as const
        ).map(([id, title]) => (
          <button
            aria-pressed={view === id}
            className={view === id ? 'active' : ''}
            key={id}
            onClick={() => setView(id)}
          >
            {title}
          </button>
        ))}
      </div>
      {view === 'stats' ? (
        recordsTable
      ) : view === 'method' ? (
        <>
          <p className="result-note">
            {result.method} · GENESIS {result.version}
          </p>
          {sourcesBlock}
          {warnings}
          <p className="result-note">
            输入 SHA256：<code>{result.sha256}</code>
          </p>
        </>
      ) : (
        gcBlock
      )}
    </>
  );

  return (
    <div className="result-view">
      <header className="result-head">
        <div>
          <label>{classificationLabel(result.classification)}</label>
          <h2>实验记录 / {result.created_at.slice(0, 19).replace('T', ' ')} UTC</h2>
        </div>
        <details
          className="result-download-menu"
          ref={exportRef}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
              event.currentTarget.open = false;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.currentTarget.open = false;
              event.currentTarget.querySelector('summary')?.focus();
            }
          }}
        >
          <summary>导出实验结果</summary>
          <div className="result-download-items">
            <button
              onClick={() =>
                download(
                  JSON.stringify(result, null, 2),
                  'genesis-experiment.json',
                  'application/json',
                )
              }
            >
              完整实验 JSON ↓
            </button>
            <button onClick={() => download(csv, 'genesis-statistics.csv', 'text/csv')}>
              统计 CSV ↓
            </button>
            {e && (
              <>
                <button onClick={() => download(e.newick, 'genesis-tree.nwk')}>Newick ↓</button>
                <button onClick={() => download(e.aligned_fasta, 'genesis-alignment.fasta')}>
                  比对 FASTA ↓
                </button>
                <button
                  onClick={() =>
                    download(
                      '\uFEFF' +
                        [
                          ['', ...e.names].map(cell).join(','),
                          ...e.matrix.map((row, i) => [cell(e.names[i]), ...row].join(',')),
                        ].join('\n'),
                      'genesis-distance.csv',
                      'text/csv',
                    )
                  }
                >
                  距离 CSV ↓
                </button>
              </>
            )}
          </div>
        </details>
      </header>
      {result.simulation && (
        <>
          <div className="metrics">
            {Object.entries(result.simulation.metrics)
              .filter(([k]) =>
                [
                  'fragment_count',
                  'coverage_fraction',
                  'accuracy_on_called_sites',
                  'damage_events',
                ].includes(k),
              )
              .map(([k, v]) => (
                <div key={k}>
                  {metricNames[k] || k}
                  <strong>
                    {v === null
                      ? '不适用'
                      : k.includes('fraction') || k === 'accuracy_on_called_sites'
                        ? (v * 100).toFixed(2) + '%'
                        : Number.isInteger(v)
                          ? v
                          : Number(v).toFixed(4)}
                  </strong>
                </div>
              ))}
          </div>
          <div className="result-tabs" aria-label="模拟结果视图">
            <button
              className={simulationView === 'compare' ? 'active' : ''}
              aria-pressed={simulationView === 'compare'}
              onClick={() => setSimulationView('compare')}
            >
              逐位共识对照
            </button>
            <button
              disabled={!result.simulation.fragments?.length}
              className={simulationView === '3d' ? 'active' : ''}
              aria-pressed={simulationView === '3d'}
              onClick={() => setSimulationView('3d')}
            >
              3D 片段观察
            </button>
          </div>
          {simulationView === '3d' && result.simulation.fragments?.length ? (
            <Suspense fallback={<p>正在加载片段视图…</p>}>
              <SimulationScene result={result} />
            </Suspense>
          ) : (
            <ConsensusChart result={result} onSaved={save} />
          )}
          {!result.simulation.fragments && (
            <p className="result-note">此历史实验未记录片段轨迹，仍可查看和导出原始共识结果。</p>
          )}
          {(() => {
            const m = result.simulation.metrics;
            const err = m.error_events || 0,
              acc = m.accuracy_on_called_sites,
              cov = m.coverage_fraction;
            return (
              <p className="result-note simulation-reading">
                {err > 0 && acc !== null && acc >= 1
                  ? `本次每个位点约有 ${Number(m.fragment_count && cov ? Math.round((m.fragment_count || 0) / Math.max(1, m.reference_length || 1)) : 0)} 个读段覆盖；${err} 次替换错误在共识阶段被多数投票纠正，因此可评估位点准确率仍为 100%，这不代表模拟没有错误，而是覆盖深度足够纠正它们。未被覆盖的位点不计入该准确率。`
                  : `共 ${err} 次替换错误，可评估位点准确率 ${acc === null ? '不适用' : (acc * 100).toFixed(2) + '%'}；覆盖率为 ${cov === null ? '不适用' : (cov * 100).toFixed(2) + '%'}，未覆盖位点单独统计。`}
              </p>
            );
          })()}
          <p className="scientific-boundary">{result.simulation.limitations}</p>
          <details className="workspace-details">
            <summary>全部模拟指标与方法</summary>
            <p className="result-note">{result.simulation.algorithm}</p>
            <dl className="simulation-all-metrics">
              {Object.entries(result.simulation.metrics).map(([k, v]) => (
                <div key={k}>
                  <dt>{metricNames[k] || k}</dt>
                  <dd>{v === null ? '不适用' : String(v)}</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}

      {e ? (
        <>
          <div className="result-tabs" role="tablist" aria-label="演化结果视图">
            <button
              role="tab"
              aria-selected={view === 'tree'}
              className={view === 'tree' ? 'active' : ''}
              onClick={() => setView('tree')}
            >
              系统发育树
            </button>
            <button
              role="tab"
              aria-selected={view === 'compare'}
              className={view === 'compare' ? 'active' : ''}
              onClick={() => setView('compare')}
            >
              比对与距离
            </button>
            <button
              role="tab"
              aria-selected={view === 'method'}
              className={view === 'method' ? 'active' : ''}
              onClick={() => setView('method')}
            >
              方法与来源
            </button>
          </div>
          <div role="tabpanel">
            {view === 'tree' ? treeView : view === 'compare' ? compareView : methodView}
          </div>
        </>
      ) : result.simulation ? (
        <details className="workspace-details">
          <summary>参考序列统计与来源</summary>
          {statsView}
        </details>
      ) : (
        statsView
      )}
      <details className="result-export">
        <summary>报告、成果文件与完整归档</summary>
        <ReportTools result={result} onSaved={save} />
        {result.job_id && <SavedFiles key={`${result.job_id}-${revision}`} jobId={result.job_id} />}
      </details>
    </div>
  );
}
