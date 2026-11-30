import { useEffect, useState } from 'react';
import Results from './Results';
import { api } from './api';
import ProjectPicker from './ProjectPicker';
import type { Result } from './types';
import './styles/results.css';
import ComparisonLab from './ComparisonLab';
import { useResearch } from './ResearchContext';

const PARAMS = [
  {
    key: 'seed',
    title: '随机种子',
    min: 0,
    max: 2147483647,
    step: 1,
    hint: '同一种子可复现同一次模拟',
  },
  {
    key: 'coverage',
    title: '目标覆盖度 ×',
    min: 1,
    max: 100,
    step: 1,
    hint: '参考序列被片段覆盖的平均倍数',
  },
  { key: 'fragment', title: '片段长度 bp', min: 10, max: 500, step: 1, hint: '每条模拟片段的长度' },
  {
    key: 'damage',
    title: '端部损伤率',
    min: 0,
    max: 1,
    step: 0.01,
    hint: '片段末端 C→T / G→A 的概率',
  },
  {
    key: 'errorRate',
    title: '替换错误率',
    min: 0,
    max: 0.25,
    step: 0.01,
    hint: '模拟测序错误引入的随机替换',
  },
] as const;

export default function ReconstructionLab({ embedded = false }: { embedded?: boolean }) {
  const { project: activeProject, loading: projectLoading } = useResearch();
  const [mode, setMode] = useState<'single' | 'comparison'>('single');
  const [batchBusy, setBatchBusy] = useState(false);
  const [tab, setTab] = useState<'parameters' | 'result'>('parameters');
  const [sequences, setSequences] = useState<
    { id: string; label: string; evidence_type?: string }[]
  >([]);
  const [reference, setReference] = useState('');
  const [project, setProject] = useState(activeProject?.id || '');
  const [values, setValues] = useState<Record<string, number>>({
    seed: 42,
    coverage: 10,
    damage: 0.1,
    errorRate: 0.01,
    fragment: 60,
  });
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/sequences?limit=200')
      .then((d) => {
        const sorted = [...d].sort(
          (a, b) =>
            Number(b.evidence_type === 'REAL_DATA') - Number(a.evidence_type === 'REAL_DATA'),
        );
        setSequences(sorted);
        if (sorted.length) setReference(sorted[0].id);
      })
      .catch((e) => setError(e.message));
  }, []);
  const set = (key: string, value: number) => {
    setValues((v) => ({ ...v, [key]: value }));
    setResult(null);
    setTab('parameters');
  };

  async function run() {
    try {
      setBusy(true);
      setError('');
      setResult(
        await api('/api/reconstructions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reference_sequence_id: reference,
            project_id: activeProject?.id || project || null,
            seed: values.seed,
            coverage: values.coverage,
            damage_rate: values.damage,
            error_rate: values.errorRate,
            fragment_length: values.fragment,
          }),
        }),
      );
      setTab('result');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const selected = sequences.find((s) => s.id === reference);

  return (
    <section
      className={embedded ? 'damage-studio damage-studio-embedded' : 'studio-page damage-studio'}
    >
      {!embedded && (
        <div className="research-heading">
          <div>
            <h1>古 DNA 损伤模拟</h1>
            <p>使用现代参考序列，观察假设性片段损伤与已知位置共识重建。</p>
          </div>
          <span className="evidence-label simulation">教学模拟 · 非古 DNA</span>
        </div>
      )}
      <div className="studio-viewbar">
        <div className="workspace-switch">
          <button
            disabled={busy || batchBusy}
            className={mode === 'single' ? 'active' : ''}
            aria-pressed={mode === 'single'}
            onClick={() => setMode('single')}
          >
            单次实验
          </button>
          <button
            disabled={busy || batchBusy}
            className={mode === 'comparison' ? 'active' : ''}
            aria-pressed={mode === 'comparison'}
            onClick={() => setMode('comparison')}
          >
            多条件对比实验
          </button>
        </div>
        {mode === 'single' && result && (
          <button
            disabled={busy}
            onClick={() => setTab(tab === 'result' ? 'parameters' : 'result')}
          >
            {tab === 'result' ? '调整参数' : '查看已保存结果'}
          </button>
        )}
      </div>
      {(mode === 'comparison' || tab === 'parameters') && (
        <fieldset className="simulation-reference" disabled={busy || batchBusy || projectLoading}>
          <label>
            参考序列
            <select
              aria-label="模拟参考序列"
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                setResult(null);
                setTab('parameters');
              }}
            >
              {sequences.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <span className="source-caption">
            {selected?.evidence_type === 'REAL_DATA'
              ? '真实现代 DNA 参考'
              : selected?.evidence_type === 'SIMULATION'
                ? '模拟序列'
                : '用户输入 · 来源未核验'}
          </span>
        </fieldset>
      )}
      {mode === 'comparison' ? (
        <ComparisonLab key={reference} reference={reference} onBusyChange={setBatchBusy} />
      ) : tab === 'result' && result ? (
        <div className="scientific-stage research-primary">
          <Results result={result} />
        </div>
      ) : (
        <fieldset className="simulation-controls" disabled={busy || projectLoading}>
          <div className="simulation-main-params">
            {PARAMS.filter((p) => ['coverage', 'fragment', 'damage'].includes(p.key)).map((p) => (
              <label key={p.key} className="param">
                <span>{p.title}</span>
                <input
                  aria-label={p.title}
                  type="number"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={values[p.key]}
                  onChange={(e) => set(p.key, Number(e.target.value))}
                />
                <small>{p.hint}</small>
              </label>
            ))}
          </div>
          <details className="studio-advanced">
            <summary>随机种子、替换错误与归档项目</summary>
            <div className="simulation-advanced-params">
              {PARAMS.filter((p) => ['seed', 'errorRate'].includes(p.key)).map((p) => (
                <label key={p.key} className="param">
                  <span>{p.title}</span>
                  <input
                    aria-label={p.title}
                    type="number"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={values[p.key]}
                    onChange={(e) => set(p.key, Number(e.target.value))}
                  />
                  <small>{p.hint}</small>
                </label>
              ))}
            </div>
            <ProjectPicker value={project} onChange={setProject} />
          </details>
          <div className="studio-runbar">
            <p>
              seed {values.seed} · 随机替换 {(values.errorRate * 100).toFixed(1)}%<br />
              <span>参数、随机种子和实际结果随任务保存。</span>
            </p>
            <button className="primary" disabled={busy || !reference} onClick={run}>
              {busy ? '模拟正在运行…' : '运行并保存模拟实验'}
            </button>
          </div>
          <ol className="simulation-method-flow" aria-label="模拟方法">
            <li>
              <strong>参考输入</strong>
              <span>已知的参考碱基</span>
            </li>
            <li>
              <strong>片段与损伤</strong>
              <span>末端转换及随机替换</span>
            </li>
            <li>
              <strong>已知坐标共识</strong>
              <span>投票恢复，平票为 N</span>
            </li>
          </ol>
          <p className="scientific-boundary">
            这不是未知 reads 映射或真实古 DNA 重建。运行后才会显示本次实际模拟片段和可评估指标。
          </p>
        </fieldset>
      )}
      {busy && (
        <p role="status" className="task-status">
          正在生成模拟片段、投票共识并保存实验…
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
