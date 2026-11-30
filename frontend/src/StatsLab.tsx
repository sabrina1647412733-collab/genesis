import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import './styles/stats.css';
import type {
  LogisticTerm,
  StatColumn,
  StatDataset,
  StatMethod,
  StatsPayload,
  SurvivalCurve,
} from './statsTypes';

type Column = StatColumn;
type Dataset = StatDataset;
type Method = StatMethod;

const METHOD_LABEL: Record<Method, string> = {
  describe: '描述性统计（Table 1）',
  compare: '组间比较',
  batch: '多指标比较（FDR）',
  logistic: '逻辑回归（OR）',
  survival: '生存分析（KM / Cox）',
  correlation: '相关性分析',
  roc: 'ROC / AUC',
};
const METHOD_NOTE: Record<Method, string> = {
  describe: '按分组输出连续变量的均值±标准差、中位数[IQR]与分类变量的 n(%)，不做插补。',
  compare: '连续结局自动选择 Welch t 或 Mann-Whitney；分类结局用卡方或 Fisher 精确检验。',
  batch: '同一分组下批量比较多个指标，并给出 Benjamini-Hochberg FDR 校正后的 q 值。',
  logistic: '二分类结局的多因素逻辑回归，输出 OR 与 95% 置信区间；观察性数据只提示关联。',
  survival: 'Kaplan-Meier 曲线 + log-rank 检验；两组时可估计 Cox 风险比 HR。',
  correlation: '连续变量间的 Pearson 或 Spearman 相关，输出相关系数、P 值与矩阵热图。',
  roc: '二分类结局的 ROC 曲线与 AUC（含 bootstrap 95% CI 与 Youden 最佳切点）。',
};

export default function StatsLab() {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [current, setCurrent] = useState<Dataset | null>(null);
  const [columns, setColumns] = useState<Column[]>([]);
  const [method, setMethod] = useState<Method>('describe');
  const [groupBy, setGroupBy] = useState('');
  const [outcome, setOutcome] = useState('');
  const [group, setGroup] = useState('');
  const [predictors, setPredictors] = useState<string[]>([]);
  const [duration, setDuration] = useState('');
  const [corrVars, setCorrVars] = useState<string[]>([]);
  const [rocPredictor, setRocPredictor] = useState('');
  const [batchOutcomes, setBatchOutcomes] = useState<string[]>([]);
  const [event, setEvent] = useState('');
  const [result, setResult] = useState<StatsPayload | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [uploadName, setUploadName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const loadDatasets = () =>
    api('/api/stats/datasets')
      .then(setDatasets)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void loadDatasets();
  }, []);

  async function openDataset(id: string) {
    setError('');
    setResult(null);
    try {
      const detail = await api('/api/stats/datasets/' + id);
      setCurrent({ ...detail, n_columns: (detail.columns || []).length });
      setColumns(detail.columns || []);
      setGroupBy('');
      setOutcome('');
      setGroup('');
      setPredictors([]);
      setDuration('');
      setEvent('');
      setCorrVars([]);
      setRocPredictor('');
      setBatchOutcomes([]);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function upload(file: File) {
    setBusy('正在解析并保存数据集…');
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const created = await api(
        '/api/stats/datasets?name=' + encodeURIComponent(uploadName || file.name),
        { method: 'POST', body },
      );
      setUploadName('');
      await loadDatasets();
      await openDataset(created.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const numeric = useMemo(() => columns.filter((c) => c.type === 'numeric'), [columns]);
  const categorical = useMemo(
    () => columns.filter((c) => c.type === 'categorical' || c.type === 'binary'),
    [columns],
  );
  const binary = useMemo(() => columns.filter((c) => c.type === 'binary'), [columns]);

  async function run() {
    if (!current) return;
    setBusy('正在计算统计量…');
    setError('');
    setResult(null);
    try {
      let payload: Record<string, unknown> = { dataset_id: current.id };
      let url = '/api/stats/describe';
      if (method === 'describe') {
        payload.group_by = groupBy || null;
        url = '/api/stats/describe';
      }
      if (method === 'compare') {
        payload = { ...payload, outcome, group, test: 'auto' };
        url = '/api/stats/compare';
      }
      if (method === 'logistic') {
        payload = { ...payload, outcome, predictors };
        url = '/api/stats/logistic';
      }
      if (method === 'survival') {
        payload = { ...payload, duration, event, group: group || null };
        url = '/api/stats/survival';
      }
      if (method === 'batch') {
        payload = { ...payload, group, outcomes: batchOutcomes };
        url = '/api/stats/compare-batch';
      }
      if (method === 'correlation') {
        payload = { ...payload, variables: corrVars };
        url = '/api/stats/correlation';
      }
      if (method === 'roc') {
        payload = { ...payload, outcome, predictor: rocPredictor };
        url = '/api/stats/roc';
      }
      const data = await api(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setResult({ method, data } as StatsPayload);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const canRun =
    !!current &&
    (method === 'describe' ||
      (method === 'compare' && !!outcome && !!group) ||
      (method === 'logistic' && !!outcome && predictors.length > 0) ||
      (method === 'survival' && !!duration && !!event) ||
      (method === 'correlation' && corrVars.length >= 2) ||
      (method === 'roc' && !!outcome && !!rocPredictor) ||
      (method === 'batch' && !!group && batchOutcomes.length > 0));

  return (
    <section className="studio-page stats-page">
      <div className="research-heading">
        <div>
          <h1>统计分析</h1>
          <p>
            上传样本表，做描述性统计、组间比较、回归与生存分析；所有结果都带样本量、效应量与 P 值。
          </p>
        </div>
        <span className="evidence-label">真实统计计算 · 不做因果推断</span>
      </div>

      <div className="stats-shell">
        <aside className="stats-rail" aria-label="数据集">
          <h2>数据集</h2>
          <div className="stats-upload">
            <label>
              数据集名称（可选）
              <input
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                placeholder="例如：队列基线表"
              />
            </label>
            <label className="editorial-dropzone">
              <strong>点击或拖入 CSV 样本表</strong>
              <small>UTF-8 · ≤ 2 MB / 5000 行</small>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void upload(f);
                  e.target.value = '';
                }}
              />
            </label>
            <p className="stats-hint">
              UTF-8 编码，≤2 MB / 5000 行；第一行为列名。文件哈希会随数据集保存。
            </p>
          </div>
          {datasets.length ? (
            <ul className="stats-datasets">
              {datasets.map((d) => (
                <li key={d.id}>
                  <button
                    className={current?.id === d.id ? 'active' : ''}
                    onClick={() => void openDataset(d.id)}
                  >
                    <strong>{d.name}</strong>
                    <small>
                      {d.n_rows} 行 · {d.n_columns} 列
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="stats-hint">还没有数据集，先上传一个 CSV。</p>
          )}
        </aside>

        <div className="stats-main">
          {!current ? (
            <div className="stats-empty">
              <p>选择一个数据集，或上传新的 CSV。</p>
              <p className="stats-hint">支持：连续变量、二分类、多分类、生存时间与事件指示。</p>
            </div>
          ) : (
            <>
              <div className="stats-methods" role="tablist" aria-label="统计方法">
                {(Object.keys(METHOD_LABEL) as Method[]).map((m) => (
                  <button
                    key={m}
                    role="tab"
                    aria-selected={method === m}
                    className={method === m ? 'active' : ''}
                    onClick={() => {
                      setMethod(m);
                      setResult(null);
                    }}
                  >
                    {METHOD_LABEL[m]}
                  </button>
                ))}
              </div>
              <p className="stats-note">{METHOD_NOTE[method]}</p>

              <div className="stats-form">
                {method === 'describe' && (
                  <label>
                    分组变量（可选）
                    <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                      <option value="">不分组（全体）</option>
                      {categorical.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {method === 'compare' && (
                  <>
                    <label>
                      结局变量
                      <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                        <option value="">请选择</option>
                        {columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}（{c.type === 'numeric' ? '连续' : '分类'}）
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      分组变量
                      <select value={group} onChange={(e) => setGroup(e.target.value)}>
                        <option value="">请选择</option>
                        {categorical.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {method === 'batch' && (
                  <>
                    <label>
                      分组变量
                      <select value={group} onChange={(e) => setGroup(e.target.value)}>
                        <option value="">请选择</option>
                        {categorical.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <fieldset className="stats-checks">
                      <legend>比较指标（可多选）</legend>
                      {columns
                        .filter((c) => c.name !== group)
                        .map((c) => (
                          <label key={c.name}>
                            <input
                              type="checkbox"
                              checked={batchOutcomes.includes(c.name)}
                              onChange={(e) =>
                                setBatchOutcomes((v) =>
                                  e.target.checked ? [...v, c.name] : v.filter((x) => x !== c.name),
                                )
                              }
                            />
                            <span>{c.name}</span>
                            <em>{c.type === 'numeric' ? '连续' : '分类'}</em>
                          </label>
                        ))}
                    </fieldset>
                  </>
                )}
                {method === 'logistic' && (
                  <>
                    <label>
                      结局变量（0/1）
                      <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                        <option value="">请选择</option>
                        {binary.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <fieldset className="stats-checks">
                      <legend>预测变量（可多选）</legend>
                      {columns
                        .filter((c) => c.name !== outcome)
                        .map((c) => (
                          <label key={c.name}>
                            <input
                              type="checkbox"
                              checked={predictors.includes(c.name)}
                              onChange={(e) =>
                                setPredictors((v) =>
                                  e.target.checked ? [...v, c.name] : v.filter((x) => x !== c.name),
                                )
                              }
                            />
                            <span>{c.name}</span>
                            <em>
                              {c.type === 'numeric'
                                ? '连续'
                                : c.type === 'binary'
                                  ? '二分类'
                                  : '分类'}
                            </em>
                          </label>
                        ))}
                    </fieldset>
                  </>
                )}
                {method === 'correlation' && (
                  <fieldset className="stats-checks">
                    <legend>选择变量（至少 2 个）</legend>
                    {numeric.map((c) => (
                      <label key={c.name}>
                        <input
                          type="checkbox"
                          checked={corrVars.includes(c.name)}
                          onChange={(e) =>
                            setCorrVars((v) =>
                              e.target.checked ? [...v, c.name] : v.filter((x) => x !== c.name),
                            )
                          }
                        />
                        <span>{c.name}</span>
                        <em>连续</em>
                      </label>
                    ))}
                  </fieldset>
                )}
                {method === 'roc' && (
                  <>
                    <label>
                      结局变量（0/1）
                      <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                        <option value="">请选择</option>
                        {binary.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      预测指标（连续）
                      <select
                        value={rocPredictor}
                        onChange={(e) => setRocPredictor(e.target.value)}
                      >
                        <option value="">请选择</option>
                        {numeric.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {method === 'survival' && (
                  <>
                    <label>
                      随访时间
                      <select value={duration} onChange={(e) => setDuration(e.target.value)}>
                        <option value="">请选择</option>
                        {numeric.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      事件指示（1=发生，0=删失）
                      <select value={event} onChange={(e) => setEvent(e.target.value)}>
                        <option value="">请选择</option>
                        {binary.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      分组（可选）
                      <select value={group} onChange={(e) => setGroup(e.target.value)}>
                        <option value="">不分组</option>
                        {categorical.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
              </div>

              <div className="stats-runbar">
                <button className="primary" disabled={!canRun || !!busy} onClick={() => void run()}>
                  {busy || '运行分析'}
                </button>
                {current && (
                  <span className="stats-meta">
                    SHA256 {current.sha256.slice(0, 16)}… · {current.n_rows} 行
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        <aside className="stats-side" aria-label="方法与边界">
          <h2>方法边界</h2>
          <ul>
            <li>只计算统计量与效应量，不自动下因果或临床结论。</li>
            <li>P 值未做多重比较校正（除说明外），多指标时应使用 FDR/Bonferroni。</li>
            <li>缺失值按完整病例分析，不做插补。</li>
            <li>统计显著不等于临床意义，需结合效应量与置信区间。</li>
          </ul>
          <h2>可复现</h2>
          <p className="stats-hint">
            数据集原始文件 SHA256、行列数与本次分析参数会随结果返回，便于论文方法学描述。
          </p>
        </aside>
      </div>

      {error && (
        <div role="alert" className="error">
          <strong>此次操作未完成</strong>
          <p>{error}</p>
        </div>
      )}
      {result && (
        <div className="stats-export">
          <button
            onClick={() => {
              const blob = new Blob(
                [
                  JSON.stringify(
                    {
                      method: result.method,
                      dataset: current?.name,
                      sha256: current?.sha256,
                      result: result.data,
                    },
                    null,
                    2,
                  ),
                ],
                { type: 'application/json' },
              );
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'genesis-stats-' + result.method + '.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            导出本次分析结果 JSON ↓
          </button>
        </div>
      )}
      {result && <StatsResult payload={result} />}
    </section>
  );
}

function StatsResult({ payload }: { payload: StatsPayload }) {
  if (payload.method === 'batch') {
    const { data } = payload;
    return (
      <section className="stats-result">
        <header>
          <h2>多指标比较 · FDR 校正</h2>
          <p>
            分组：{data.group} · 共 {data.n_outcomes} 个指标
          </p>
        </header>
        <div className="scroll">
          <table className="stats-table">
            <thead>
              <tr>
                <th>指标</th>
                <th>检验方法</th>
                <th className="num">n</th>
                <th className="num">P（原始）</th>
                <th className="num">q（FDR）</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr
                  key={r.outcome}
                  className={r.p_adjusted != null && r.p_adjusted < 0.05 ? 'sig-row' : ''}
                >
                  <td>{r.outcome}</td>
                  <td>{r.method || '—'}</td>
                  <td className="num">{r.n ?? '—'}</td>
                  <td className="num">
                    {r.p_value == null ? '—' : r.p_value < 0.001 ? '< 0.001' : r.p_value.toFixed(3)}
                  </td>
                  <td className="num">
                    {r.p_adjusted == null
                      ? '—'
                      : r.p_adjusted < 0.001
                        ? '< 0.001'
                        : r.p_adjusted.toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="stats-foot">{data.note}</p>
      </section>
    );
  }
  if (payload.method === 'describe') {
    const { data } = payload;
    const parseLevels = (s?: string): Map<string, string> => {
      const m = new Map<string, string>();
      if (!s || !s.includes(';')) return m;
      for (const part of s.split(';')) {
        const trimmed = part.trim();
        const idx = trimmed.indexOf(' ');
        if (idx > 0) m.set(trimmed.slice(0, idx), trimmed.slice(idx + 1).trim());
      }
      return m;
    };
    return (
      <section className="stats-result">
        <header>
          <h2>描述性统计（Table 1）</h2>
          <p>
            {data.n_rows} 行{data.group_by ? ` · 按「${data.group_by}」分组` : ' · 全体'}
          </p>
        </header>
        <div className="scroll">
          <table className="stats-table">
            <thead>
              <tr>
                <th>变量</th>
                <th>类型</th>
                {data.group_by ? (
                  data.groups.map((g) => (
                    <th key={g} className="num">
                      {g}
                    </th>
                  ))
                ) : (
                  <th className="num">总体</th>
                )}
                {data.group_by && data.groups.length === 2 && <th className="num">SMD</th>}
              </tr>
            </thead>
            <tbody>
              {data.table.flatMap((row) => {
                const isCat = row.type !== 'numeric';
                const groupMaps: Map<string, string>[] = data.group_by
                  ? data.groups.map((g) => parseLevels(row.groups[g]?.display))
                  : [parseLevels(row.overall?.display)];
                const levelKeys: string[] = isCat
                  ? [...new Set(groupMaps.flatMap((m) => Array.from(m.keys())))]
                  : [];
                if (isCat && levelKeys.length > 1) {
                  return [
                    <tr key={row.variable} className="cat-parent">
                      <td>{row.variable}</td>
                      <td>分类</td>
                      {data.group_by ? (
                        data.groups.map((g) => <td key={g} className="num"></td>)
                      ) : (
                        <td className="num"></td>
                      )}
                      {data.group_by && data.groups.length === 2 && (
                        <td className="num">{row.smd == null ? '—' : row.smd.toFixed(3)}</td>
                      )}
                    </tr>,
                    ...levelKeys.map((lv) => (
                      <tr key={`${row.variable}-${lv}`} className="cat-sub">
                        <td>{lv}</td>
                        <td></td>
                        {groupMaps.map((m, idx) => (
                          <td key={idx} className="num">
                            {m.get(lv) || '0 (0.0%)'}
                          </td>
                        ))}
                        {data.group_by && data.groups.length === 2 && <td className="num"></td>}
                      </tr>
                    )),
                  ];
                }
                return [
                  <tr key={row.variable}>
                    <td>{row.variable}</td>
                    <td>{row.type === 'numeric' ? '连续' : '分类'}</td>
                    {data.group_by ? (
                      data.groups.map((g) => (
                        <td key={g} className="num">
                          {row.groups[g]?.display || '—'}
                        </td>
                      ))
                    ) : (
                      <td className="num">{row.overall?.display || '—'}</td>
                    )}
                    {data.group_by && data.groups.length === 2 && (
                      <td className="num">{row.smd == null ? '—' : row.smd.toFixed(3)}</td>
                    )}
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
        <p className="stats-foot">{data.note}</p>
      </section>
    );
  }
  if (payload.method === 'compare') {
    const { data } = payload;
    const tableRows = data.table ? Object.entries(data.table) : [];
    return (
      <section className="stats-result">
        <header>
          <h2>组间比较</h2>
          <p>
            {data.method} · n = {data.n}
          </p>
        </header>
        <div className="stats-kpis">
          <div>
            统计量
            <strong>{data.statistic === null ? '—' : Number(data.statistic).toFixed(3)}</strong>
          </div>
          <div>
            P 值<strong>{data.p_value < 0.001 ? '< 0.001' : data.p_value.toFixed(3)}</strong>
          </div>
          {data.effect && (
            <div>
              {data.effect.type === 'odds_ratio'
                ? 'OR'
                : data.effect.type === 'cramers_v'
                  ? "Cramér's V"
                  : '效应差值'}
              <strong>
                {data.effect.value === null ? '不可估计' : Number(data.effect.value).toFixed(3)}
              </strong>
            </div>
          )}
        </div>
        {tableRows.length > 0 && (
          <div className="scroll">
            <table className="stats-table">
              <thead>
                <tr>
                  <th></th>
                  {Object.keys(tableRows[0][1]).map((k) => (
                    <th key={k} className="num">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.map(([g, row]) => (
                  <tr key={g}>
                    <td>{g}</td>
                    {Object.keys(row).map((k) => (
                      <td key={k} className="num">
                        {row[k]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.assumptions && (
          <p className="stats-foot assumptions">
            {data.assumptions.reason}
            {data.assumptions.shapiro_group1_p != null &&
              `　Shapiro-Wilk P：组1 ${data.assumptions.shapiro_group1_p.toFixed(3)}、组2 ${data.assumptions.shapiro_group2_p?.toFixed(3) ?? '—'}；`}
            {data.assumptions.levene_p != null &&
              `Levene 方差齐性 P = ${data.assumptions.levene_p.toFixed(3)}。`}
            {data.assumptions.min_expected != null &&
              `最小期望频数 ${data.assumptions.min_expected.toFixed(1)}。`}
          </p>
        )}
        <p className="stats-foot">{data.interpretation}</p>
      </section>
    );
  }
  if (payload.method === 'logistic') {
    const { data } = payload;
    const max = Math.max(...data.terms.map((t) => t.ci_high), 2);
    return (
      <section className="stats-result">
        <header>
          <h2>逻辑回归 · OR 森林图</h2>
          <p>
            {data.method} · n = {data.n} · 事件 {data.events} · pseudo R² ={' '}
            {data.fit.pseudo_r2.toFixed(3)}
          </p>
        </header>
        <ForestPlot terms={data.terms} max={max} />
        <div className="scroll">
          <table className="stats-table">
            <thead>
              <tr>
                <th>变量</th>
                <th className="num">OR</th>
                <th className="num">95% CI</th>
                <th className="num">P</th>
              </tr>
            </thead>
            <tbody>
              {data.terms.map((t) => (
                <tr key={t.term}>
                  <td>{t.term}</td>
                  <td className="num">{t.or.toFixed(3)}</td>
                  <td className="num">
                    {t.ci_low.toFixed(3)} – {t.ci_high.toFixed(3)}
                  </td>
                  <td className="num">{t.p_value < 0.001 ? '< 0.001' : t.p_value.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="stats-foot">{data.note}</p>
      </section>
    );
  }
  if (payload.method === 'correlation') {
    const { data } = payload;
    const m = data.matrix;
    return (
      <section className="stats-result">
        <header>
          <h2>相关性分析</h2>
          <p>
            {data.method} · n = {data.n}
          </p>
        </header>
        <div className="corr-wrap">
          <table className="stats-table corr-matrix">
            <thead>
              <tr>
                <th></th>
                {m.labels.map((l) => (
                  <th key={l}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.values.map((row, i) => (
                <tr key={i}>
                  <th>{m.labels[i]}</th>
                  {row.map((v, j) => (
                    <td
                      key={j}
                      style={{ background: `rgba(143,179,182,${Math.min(1, Math.abs(v)) * 0.55})` }}
                    >
                      {v.toFixed(2)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="scroll">
          <table className="stats-table">
            <thead>
              <tr>
                <th>变量对</th>
                <th className="num">r</th>
                <th className="num">P</th>
              </tr>
            </thead>
            <tbody>
              {data.pairs.map((p) => (
                <tr key={p.x + '|' + p.y}>
                  <td>
                    {p.x} × {p.y}
                  </td>
                  <td className="num">{p.r.toFixed(3)}</td>
                  <td className="num">{p.p_value < 0.001 ? '< 0.001' : p.p_value.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="stats-foot">{data.note}</p>
      </section>
    );
  }
  if (payload.method === 'roc') {
    const { data } = payload;
    const W = 560,
      H = 460,
      pad = 54;
    const sx = (v: number) => pad + v * (W - pad - 24),
      sy = (v: number) => H - pad - v * (H - pad - 40);
    return (
      <section className="stats-result">
        <header>
          <h2>ROC 曲线</h2>
          <p>
            {data.method} · n = {data.n}（阳性 {data.positives} / 阴性 {data.negatives}）
          </p>
        </header>
        <div className="roc-flex">
          <svg
            className="stats-chart roc-chart"
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label="ROC 曲线"
          >
            <line x1={pad} y1={H - pad} x2={W - 24} y2={H - pad} stroke="#5d7b82" />
            <line x1={pad} y1={H - pad} x2={pad} y2={40} stroke="#5d7b82" />
            <line
              x1={pad}
              y1={H - pad}
              x2={W - 24}
              y2={40}
              stroke="#5d7b82"
              strokeDasharray="5 5"
              opacity=".5"
            />
            <path
              d={data.points
                .map((p, i) => `${i ? 'L' : 'M'}${sx(p.fpr).toFixed(1)} ${sy(p.tpr).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke="#9bc9cf"
              strokeWidth="2"
            />
            <circle
              cx={sx(1 - data.optimal.specificity)}
              cy={sy(data.optimal.sensitivity)}
              r="4"
              fill="#c6a882"
            />
            {[0, 0.25, 0.5, 0.75, 1].map((v) => (
              <g key={v}>
                <text x={sx(v)} y={H - pad + 18} fill="#7f97a3" fontSize="10" textAnchor="middle">
                  {(v * 100).toFixed(0)}%
                </text>
                <text x={pad - 8} y={sy(v) + 4} fill="#7f97a3" fontSize="10" textAnchor="end">
                  {(v * 100).toFixed(0)}%
                </text>
              </g>
            ))}
            <text x={W / 2} y={H - 10} fill="#8ba0a8" fontSize="11" textAnchor="middle">
              1 − 特异度（假阳性率）
            </text>
            <text
              x="14"
              y={H / 2}
              fill="#8ba0a8"
              fontSize="11"
              textAnchor="middle"
              transform={`rotate(-90 14 ${H / 2})`}
            >
              灵敏度（真阳性率）
            </text>
          </svg>
          <div className="stats-kpis roc-kpis">
            <div>
              AUC<strong>{data.auc.toFixed(3)}</strong>
              <small>
                95% CI {data.ci_low?.toFixed(3)}–{data.ci_high?.toFixed(3)}
              </small>
            </div>
            <div>
              最佳切点<strong>{data.optimal.threshold?.toFixed(3)}</strong>
              <small>
                灵敏度 {(data.optimal.sensitivity * 100).toFixed(1)}% · 特异度{' '}
                {(data.optimal.specificity * 100).toFixed(1)}%
              </small>
            </div>
          </div>
        </div>
        <p className="stats-foot">{data.note}</p>
      </section>
    );
  }
  const { data } = payload;
  return (
    <section className="stats-result">
      <header>
        <h2>生存分析</h2>
        <p>
          {data.method} · n = {data.n} · 事件 {data.events}
        </p>
      </header>
      <KaplanMeier curves={data.curves} />
      <div className="stats-kpis">
        {data.curves.map((c) => (
          <div key={c.group}>
            {c.group} 中位生存<strong>{c.median === null ? '未达到' : c.median.toFixed(1)}</strong>
          </div>
        ))}
        {data.logrank && (
          <div>
            log-rank P
            <strong>
              {data.logrank.p_value < 0.001 ? '< 0.001' : data.logrank.p_value.toFixed(3)}
            </strong>
          </div>
        )}
        {data.cox && (
          <div>
            HR（{data.cox.comparison} vs {data.cox.reference}）
            <strong>{data.cox.hr.toFixed(2)}</strong>
          </div>
        )}
      </div>
      <p className="stats-foot">
        {data.note}
        {data.cox ? ` ${data.cox.note}` : ''}
      </p>
    </section>
  );
}

function ForestPlot({ terms, max }: { terms: LogisticTerm[]; max: number }) {
  const W = 720,
    H = Math.max(120, terms.length * 44 + 40),
    pad = 210;
  const x = (v: number) => pad + (Math.log(v) / Math.log(max)) * (W - pad - 70);
  return (
    <svg className="stats-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="OR 森林图">
      <line x1={x(1)} y1={24} x2={x(1)} y2={H - 18} stroke="#5d7b82" strokeDasharray="4 4" />
      <text x={x(1)} y={H - 6} fill="#7f97a3" fontSize="10" textAnchor="middle">
        OR = 1
      </text>
      {terms.map((t, i) => {
        const y = 38 + i * 44;
        return (
          <g key={t.term}>
            <text x={pad - 10} y={y + 4} fill="#b9ccd0" fontSize="11" textAnchor="end">
              {t.term}
            </text>
            <line
              x1={x(t.ci_low)}
              y1={y}
              x2={x(t.ci_high)}
              y2={y}
              stroke="#8fb3b6"
              strokeWidth="1.4"
            />
            <circle cx={x(t.or)} cy={y} r="4" fill={t.significant ? '#c6a882' : '#8fb3b6'} />
            <text x={W - 8} y={y + 4} fill="#8ba0a8" fontSize="10" textAnchor="end">
              {t.or.toFixed(2)} ({t.ci_low.toFixed(2)}–{t.ci_high.toFixed(2)})
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function KaplanMeier({ curves }: { curves: SurvivalCurve[] }) {
  const W = 720,
    H = 300,
    pad = { l: 46, r: 16, t: 16, b: 34 };
  const maxT = Math.max(...curves.flatMap((c) => c.timeline), 1);
  const sx = (t: number) => pad.l + (t / maxT) * (W - pad.l - pad.r);
  const sy = (s: number) => pad.t + (1 - s) * (H - pad.t - pad.b);
  const colors = ['#8fb3b6', '#c6a882', '#9db9ab', '#b0a0c0', '#9aa8c0'];
  return (
    <svg
      className="stats-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Kaplan-Meier 生存曲线"
    >
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <g key={v}>
          <line x1={pad.l} y1={sy(v)} x2={W - pad.r} y2={sy(v)} stroke="#31474f" strokeWidth=".8" />
          <text x={pad.l - 8} y={sy(v) + 4} fill="#7f97a3" fontSize="10" textAnchor="end">
            {(v * 100).toFixed(0)}%
          </text>
        </g>
      ))}
      {curves.map((c, i) => {
        const d = c.timeline
          .map((t, j) => `${j ? 'L' : 'M'}${sx(t).toFixed(1)} ${sy(c.survival[j]).toFixed(1)}`)
          .join(' ');
        return (
          <path
            key={c.group}
            d={d}
            fill="none"
            stroke={colors[i % colors.length]}
            strokeWidth="1.8"
          />
        );
      })}
      {curves.map((c, i) => (
        <g key={'l' + c.group}>
          <rect
            x={pad.l + i * 130}
            y={H - 16}
            width="10"
            height="3"
            fill={colors[i % colors.length]}
          />
          <text x={pad.l + i * 130 + 16} y={H - 11} fill="#a8bfc4" fontSize="10">
            {c.group}（n={c.n}）
          </text>
        </g>
      ))}
      <text x={W - pad.r} y={H - 4} fill="#7f97a3" fontSize="10" textAnchor="end">
        时间
      </text>
    </svg>
  );
}
