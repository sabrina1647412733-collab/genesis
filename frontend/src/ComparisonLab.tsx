import { useEffect, useState } from 'react';
import { api } from './api';
import { useResearch } from './ResearchContext';
import ComparisonResults, { type Comparison, type Condition } from './ComparisonResults';

const FACTORS = [
  { key: 'damage_rate', label: '损伤率', min: 0, max: 1, step: 0.01 },
  { key: 'coverage', label: '覆盖度 ×', min: 1, max: 100, step: 1 },
  { key: 'fragment_length', label: '片段长度 bp', min: 10, max: 500, step: 1 },
  { key: 'error_rate', label: '替换错误率', min: 0, max: 0.25, step: 0.01 },
] as const;
export default function ComparisonLab({
  reference,
  onBusyChange,
}: {
  reference: string;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { project, loading } = useResearch();
  const [conditions, setConditions] = useState<Condition[]>(
    [0, 0.1, 0.3].map((damage_rate) => ({
      damage_rate,
      coverage: 10,
      fragment_length: 60,
      error_rate: 0.01,
    })),
  );
  const [repeats, setRepeats] = useState(3),
    [seed, setSeed] = useState(42),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [comparison, setComparison] = useState<Comparison | null>(null);
  const patch = (index: number, key: keyof Condition, value: number) =>
    setConditions((rows) => rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  async function run() {
    setBusy(true);
    setError('');
    let created: Comparison | null = null;
    try {
      created = await api('/api/comparisons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference_sequence_id: reference,
          project_id: project?.id || null,
          conditions,
          repeats,
          base_seed: seed,
        }),
      });
      setComparison(created);
      setComparison(await api('/api/comparisons/' + created!.id + '/run', { method: 'POST' }));
    } catch (e) {
      setError((e as Error).message);
      if (created) {
        try {
          setComparison(await api('/api/comparisons/' + created.id));
        } catch {}
      }
    } finally {
      setBusy(false);
    }
  }
  async function retry() {
    if (!comparison) return;
    setBusy(true);
    setError('');
    try {
      setComparison(await api('/api/comparisons/' + comparison.id + '/run', { method: 'POST' }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const count = conditions.length * repeats;
  const [factor, setFactor] = useState<keyof Condition>('damage_rate'),
    [advanced, setAdvanced] = useState(false),
    [editing, setEditing] = useState(true);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  useEffect(
    () => () => {
      onBusyChange?.(false);
    },
    [onBusyChange],
  );
  const activeFactor = FACTORS.find((f) => f.key === factor)!;
  const common = (key: keyof Condition) =>
    conditions.every((c) => c[key] === conditions[0][key]) ? conditions[0][key] : '';
  const setCommon = (key: keyof Condition, value: number) =>
    setConditions((rows) => rows.map((c) => ({ ...c, [key]: value })));
  useEffect(() => {
    if (comparison?.status === 'completed') setEditing(false);
  }, [comparison]);
  return (
    <section className="comparison-lab comparison-design">
      {comparison && !editing && (
        <div className="comparison-return">
          <button disabled={busy} onClick={() => setEditing(true)}>
            调整条件，创建下一批实验
          </button>
          <span>已保存的批次及结果保持不变</span>
        </div>
      )}
      <fieldset disabled={busy || loading} hidden={!editing}>
        <div className="comparison-design-heading">
          <h2>设计对比条件</h2>
          <p>同一参考序列，各条件独立重复。默认比较一个变量，也可逐组设置全部参数。</p>
        </div>
        <div className="comparison-setup">
          <label>
            变化参数
            <select
              aria-label="变化参数"
              value={factor}
              onChange={(e) => setFactor(e.target.value as keyof Condition)}
            >
              {FACTORS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            每组重复次数
            <input
              aria-label="每组重复次数"
              type="number"
              min="1"
              max="5"
              value={repeats}
              onChange={(e) => setRepeats(Number(e.target.value))}
            />
          </label>
          <label>
            基准随机种子
            <input
              aria-label="对比基准随机种子"
              type="number"
              min="0"
              max="2147483647"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value))}
            />
          </label>
        </div>
        {!advanced ? (
          <>
            <div className="factor-values" aria-label="对比条件">
              {conditions.map((c, i) => (
                <label key={i}>
                  <span>条件 {i + 1}</span>
                  <input
                    aria-label={`条件${i + 1} ${factor}`}
                    type="number"
                    value={c[factor]}
                    min={activeFactor.min}
                    max={activeFactor.max}
                    step={activeFactor.step}
                    onChange={(e) => patch(i, factor, Number(e.target.value))}
                  />
                  <button
                    disabled={conditions.length <= 2}
                    aria-label={`移除条件${i + 1}`}
                    onClick={() => setConditions((rows) => rows.filter((_, j) => j !== i))}
                  >
                    移除
                  </button>
                </label>
              ))}
            </div>
            <details className="studio-advanced">
              <summary>其他参数（统一应用到所有条件）</summary>
              <div className="comparison-common">
                {FACTORS.filter((f) => f.key !== factor).map((f) => (
                  <label key={f.key}>
                    {f.label}
                    <input
                      aria-label={'公共 ' + f.key}
                      type="number"
                      value={common(f.key)}
                      placeholder="各组不同"
                      min={f.min}
                      max={f.max}
                      step={f.step}
                      onChange={(e) => setCommon(f.key, Number(e.target.value))}
                    />
                  </label>
                ))}
              </div>
              <p>
                这些输入会明确设置所有组的对应参数；留空表示各组当前不同，逐组值可在下方完整设置中查看。
              </p>
            </details>
          </>
        ) : (
          <div className="scroll">
            <table className="comparison-conditions">
              <thead>
                <tr>
                  <th>条件</th>
                  {FACTORS.map((f) => (
                    <th key={f.key}>{f.label}</th>
                  ))}
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {conditions.map((c, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    {FACTORS.map((f) => (
                      <td key={f.key}>
                        <input
                          aria-label={`条件${i + 1} ${f.key}`}
                          type="number"
                          value={c[f.key]}
                          min={f.min}
                          max={f.max}
                          step={f.step}
                          onChange={(e) => patch(i, f.key, Number(e.target.value))}
                        />
                      </td>
                    ))}
                    <td>
                      <button
                        disabled={conditions.length <= 2}
                        onClick={() => setConditions((rows) => rows.filter((_, j) => j !== i))}
                      >
                        移除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="comparison-edit-tools">
          <button
            disabled={conditions.length >= 6}
            onClick={() => setConditions((rows) => [...rows, { ...rows[rows.length - 1] }])}
          >
            添加条件
          </button>
          <button aria-pressed={advanced} onClick={() => setAdvanced((v) => !v)}>
            {advanced ? '返回单变量视图' : '逐组设置所有参数'}
          </button>
        </div>
        <div className="studio-runbar">
          <p>
            {conditions.length} 组 × {repeats} 次 = {count} 次模拟
            <br />
            <span>最多 20 次、200 万模拟碱基；服务器校验后依次计算。</span>
          </p>
          <button
            className="primary"
            disabled={
              !reference ||
              count > 20 ||
              count < 2 ||
              !Number.isInteger(repeats) ||
              !Number.isInteger(seed)
            }
            onClick={run}
          >
            {busy ? '逐次模拟并保存中…' : `运行 ${count} 次真实模拟并保存`}
          </button>
        </div>
        <details className="studio-advanced">
          <summary>随机种子规则与解释边界</summary>
          <p>
            种子 = 基准种子 + 条件编号（从 0 开始）× 重复次数 +
            重复编号。每次实验独立保存真实结果；多个参数同时变化时不归因于单一因素。
          </p>
        </details>
      </fieldset>
      {busy && (
        <p role="status" className="task-status">
          正在顺序执行实际模拟并保存…
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {comparison?.status === 'pending' && (
        <button disabled={busy} onClick={retry}>
          继续运行已保存的待运行批次
        </button>
      )}
      {comparison && (
        <div className="scientific-stage research-primary">
          <ComparisonResults comparison={comparison} />
        </div>
      )}
    </section>
  );
}
