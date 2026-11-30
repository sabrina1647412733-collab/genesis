import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Results from './Results';
import { sequencePreview } from './sequencePreview';
import { api } from './api';
import ProjectPicker from './ProjectPicker';
import SequenceLibrary from './SequenceLibrary';
import type { DistanceModel, Manifest, Result } from './types';
import './styles/results.css';
import { useResearch } from './ResearchContext';
import { archiveHash, labHash, type ResearchMode } from './navigation';
const ReconstructionLab = lazy(() => import('./ReconstructionLab'));
export type LabState = {
  fasta: string;
  project: string;
  confirmed: boolean;
  manifest: Manifest | null;
  result: Result | null;
};
type RecentJob = { id: string; algorithm: string; status: string; created_at: string };
const METHOD: Record<string, string> = {
  statistics: '序列统计',
  evolution: '比对与演化',
  reconstruction: '损伤模拟',
};
const STATUS: Record<string, string> = {
  completed: '已完成',
  failed: '失败',
  running: '运行中',
  pending: '等待',
};

export default function Workbench({
  initialMode = 'genome',
  state,
  setState,
}: {
  initialMode?: ResearchMode;
  state: LabState;
  setState: (value: LabState) => void;
}) {
  const [mode, setMode] = useState<ResearchMode>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);
  const { project: activeProject } = useResearch();
  const currentProject = useRef(activeProject?.id || '');
  currentProject.current = activeProject?.id || '';
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [tab, setTab] = useState<'input' | 'result'>('input'),
    [selected, setSelected] = useState(0);
  const preview = useMemo(() => sequencePreview(state.fasta), [state.fasta]);
  const [recent, setRecent] = useState<RecentJob[]>([]);
  useEffect(() => {
    let alive = true;
    api('/api/jobs?limit=4')
      .then((rows: RecentJob[]) => {
        if (alive) setRecent(rows);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [state.result]);
  useEffect(() => {
    if (state.result) setTab('result');
  }, [state.result]);
  const [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [distanceModel, setDistanceModel] = useState<DistanceModel>('k2p'),
    [outgroup, setOutgroup] = useState('');
  useEffect(() => {
    if (outgroup && !preview.records.some((r) => r.id === outgroup)) {
      setOutgroup('');
    }
  }, [preview.records, outgroup]);
  const patch = (part: Partial<LabState>) => setState({ ...state, ...part });
  const switchMode = (next: ResearchMode) => {
    if (next === mode) return;
    setMode(next);
    // 保留输入、清掉上一种分析的结果，避免把统计结果误读成进化结果。
    // 同时切回输入视图：否则会停在已清空的「查看结果」分支，页面一片空白。
    setState({ ...state, result: null, confirmed: false });
    setTab('input');
    history.replaceState(null, '', labHash(next));
  };
  const change = (text: string) => {
    patch({ fasta: text, result: null, manifest: null, confirmed: false });
    setError('');
  };
  async function sample() {
    setBusy('读取已核验数据集…');
    setError('');
    try {
      const d = await api('/api/dataset');
      patch({ fasta: d.fasta, manifest: d.manifest, result: null, confirmed: false });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function upload(f: File) {
    setBusy('校验并保存 FASTA…');
    setError('');
    try {
      if (f.size > 200000) throw Error('文件不得超过 200 KB');
      const body = new FormData();
      body.append('file', f);
      await api('/api/uploads', { method: 'POST', body });
      change((await f.text()).replace(/^\uFEFF/, ''));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function run(evolution: boolean) {
    const submittedProject = currentProject.current;
    const modelLabel =
      distanceModel === 'k2p' ? 'K2P' : distanceModel === 'jc69' ? 'JC69' : 'p-distance';
    setBusy(
      evolution
        ? `MAFFT 比对 → ${modelLabel} 距离矩阵 → NJ 构树；正在执行真实算法…`
        : '正在计算碱基统计与线粒体 ORF 质控并保存任务…',
    );
    setError('');
    patch({ result: null });
    try {
      const result = await api(evolution ? '/api/evolution' : '/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fasta: state.fasta,
          homologous_confirmed: state.confirmed,
          project_id: submittedProject || null,
          ...(evolution ? { distance_model: distanceModel, outgroup: outgroup || null } : {}),
        }),
      });
      if (mounted.current && currentProject.current === submittedProject) patch({ result });
      else if (mounted.current) setError('实验已保存在原研究项目，请到研究成果打开。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  const evolution = mode === 'evolution';
  const simulation = mode === 'simulation';
  const recordCount = state.fasta.split(/\r?\n/).filter((l) => l.startsWith('>')).length;
  const hasInput = !!state.fasta.trim(),
    hasResult = !!state.result;
  const current = preview.records[selected] || preview.records[0];
  const total = preview.records.reduce((n, r) => n + r.length, 0);
  const gcValues = preview.records.map((r) => r.gc).filter((v): v is number => v !== null);
  const gcRange = gcValues.length
    ? `${Math.min(...gcValues).toFixed(1)}–${Math.max(...gcValues).toFixed(1)}%`
    : '—';
  const canRun =
    !busy && hasInput && preview.issues.length === 0 && (!evolution || state.confirmed);

  return (
    <section
      className={`studio-page sequence-studio${simulation ? ' damage-mode' : ''}${tab === 'result' && hasResult && !simulation ? ' reading-result' : ''}`}
    >
      <div className="research-heading">
        <div>
          <h1>{simulation ? '古 DNA 损伤模拟' : evolution ? '演化研究' : 'DNA 序列分析'}</h1>
          <p>
            {simulation
              ? '使用现代参考序列，观察假设性片段损伤与已知位置共识重建。'
              : evolution
                ? '选择可比的同源序列，完成真实比对与无根基因树推断。'
                : '加载参考数据或导入 FASTA，检查后运行并保存。'}
          </p>
        </div>
        <span className={`evidence-label${simulation ? ' simulation' : ''}`}>
          {simulation
            ? '教学模拟 · 非古 DNA'
            : evolution
              ? '模型推断 · bootstrap 支持度'
              : '实际序列计算'}
        </span>
      </div>
      <div className="studio-viewbar">
        {!simulation ? (
          <div className="workspace-switch">
            <button
              className={tab === 'input' ? 'active' : ''}
              aria-pressed={tab === 'input'}
              onClick={() => setTab('input')}
            >
              输入序列
            </button>
            <button
              disabled={!hasResult}
              className={tab === 'result' ? 'active' : ''}
              aria-pressed={tab === 'result'}
              onClick={() => setTab('result')}
            >
              查看结果
            </button>
          </div>
        ) : (
          <span className="simulation-mode-note">仅作教学模拟，非真实古 DNA 复原</span>
        )}
        <div className="analysis-switch" role="group" aria-label="分子实验模式">
          <button
            className={mode === 'genome' ? 'active' : ''}
            aria-pressed={mode === 'genome'}
            onClick={() => switchMode('genome')}
          >
            序列统计
          </button>
          <button
            className={mode === 'evolution' ? 'active' : ''}
            aria-pressed={mode === 'evolution'}
            onClick={() => switchMode('evolution')}
          >
            比对与演化
          </button>
          <button
            className={mode === 'simulation' ? 'active sim-tab' : 'sim-tab'}
            aria-pressed={mode === 'simulation'}
            onClick={() => switchMode('simulation')}
          >
            损伤模拟
          </button>
        </div>
      </div>
      {simulation ? (
        <Suspense
          fallback={
            <div className="page-loading" role="status">
              正在载入损伤模拟…
            </div>
          }
        >
          <ReconstructionLab embedded key={activeProject?.id || 'unassigned'} />
        </Suspense>
      ) : tab === 'input' || !state.result ? (
        <fieldset className="sequence-shell" disabled={!!busy}>
          <aside className="sequence-rail" aria-label="数据与最近实验">
            <section>
              <h2>输入概览</h2>
              <dl className="rail-facts">
                <div>
                  <dt>序列</dt>
                  <dd>{preview.records.length} 条</dd>
                </div>
                <div>
                  <dt>总长</dt>
                  <dd>{total.toLocaleString()} bp</dd>
                </div>
                <div>
                  <dt>GC 范围</dt>
                  <dd>{gcRange}</dd>
                </div>
                <div>
                  <dt>来源</dt>
                  <dd>{state.manifest ? 'NCBI RefSeq' : '用户输入'}</dd>
                </div>
              </dl>
              <p className="rail-note">
                {state.manifest ? '已核验现代鸟类 COX1 缓存' : '序列来源尚未核验'}
              </p>
            </section>
            <section>
              <h2>最近实验</h2>
              {recent.length ? (
                <ul className="rail-jobs">
                  {recent.map((job) => (
                    <li key={job.id}>
                      <a href={archiveHash('experiments', job.id)}>
                        <strong>{METHOD[job.algorithm] || job.algorithm}</strong>
                        <small>
                          {new Date(job.created_at).toLocaleDateString('zh-CN')} ·{' '}
                          {job.id.slice(0, 8)}
                        </small>
                        <em>{STATUS[job.status] || job.status}</em>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rail-note">还没有实验记录。</p>
              )}
            </section>
          </aside>

          <div className="sequence-main">
            <div className="sequence-sourcebar">
              <div className="input-actions">
                <button onClick={sample}>加载鸟类 COX1 ↗</button>
                <label className="editorial-upload-btn">
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    aria-hidden="true"
                  >
                    <path d="M8 10.5V2.5M4.5 6 8 2.5 11.5 6M2.5 12.5h11" />
                  </svg>
                  <span>导入 FASTA 文件</span>
                  <input
                    aria-label="上传 FASTA"
                    type="file"
                    accept=".fa,.fasta,.fna,.txt"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void upload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              <span>
                {preview.records.length} 条序列 / {total.toLocaleString()} bp
              </span>
            </div>
            <p className="source-caption">
              {state.manifest
                ? `真实参考数据 · NCBI RefSeq · ${state.manifest.records.length} 条现代鸟类 COX1`
                : '用户输入 · 序列来源尚未核验'}
            </p>
            <label className="editor-label" htmlFor="fasta-editor">
              FASTA 序列<span>{recordCount} 条标题</span>
            </label>
            <textarea
              id="fasta-editor"
              aria-label="FASTA 序列"
              value={state.fasta}
              onChange={(e) => change(e.target.value)}
              placeholder={'>序列标题\nACGT…'}
              spellCheck={false}
            />
            <div className="sequence-editor-foot">
              <p>A/C/G/T/N · ≤200 KB · 标题不可重复</p>
              <span>输入预览，提交后由服务器严格校验</span>
            </div>
            {preview.issues.length > 0 && (
              <div role="alert" className="input-issues">
                {preview.issues.map((t) => (
                  <p key={t}>{t}</p>
                ))}
              </div>
            )}
            {current && (
              <div className="sequence-preview-line">
                <label>
                  预览序列
                  <select
                    aria-label="预览输入序列"
                    value={preview.records.indexOf(current)}
                    onChange={(e) => setSelected(Number(e.target.value))}
                  >
                    {preview.records.map((r, i) => (
                      <option key={i} value={i}>
                        {r.id}
                      </option>
                    ))}
                  </select>
                </label>
                <span>
                  {current.length} bp · GC{' '}
                  {current.gc === null ? '不适用' : current.gc.toFixed(2) + '%'} · N{' '}
                  {current.unknown}
                </span>
                <div className="base-ribbon" aria-label="选中序列前 180 个碱基">
                  {[...current.sequence.slice(0, 180)].map((b, i) => (
                    <i key={i} data-base={b} title={`位点 ${i + 1}: ${b}`} />
                  ))}
                </div>
                <small>显示前 {Math.min(180, current.length)} bp</small>
              </div>
            )}
          </div>

          <aside className="sequence-side" aria-label="运行与方法">
            {evolution && (
              <div className="evo-params">
                <div className="evo-param-group">
                  <span className="evo-param-label">进化距离模型</span>
                  <div className="model-switch" role="group" aria-label="进化距离模型">
                    {(
                      [
                        ['p-distance', 'p-distance'],
                        ['jc69', 'JC69'],
                        ['k2p', 'K2P'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        type="button"
                        key={id}
                        className={distanceModel === id ? 'active' : ''}
                        aria-pressed={distanceModel === id}
                        onClick={() => setDistanceModel(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <small className="evo-param-hint">
                    {distanceModel === 'k2p'
                      ? 'Kimura 双参数模型，区分转换与颠换，为线粒体 COX1 标准模型。'
                      : distanceModel === 'jc69'
                        ? 'Jukes-Cantor 模型，假设等速率替代并校正多重替换。'
                        : '原始碱基差异比例，不做多重替换校正。'}
                  </small>
                </div>
                <label className="evo-param-group">
                  <span className="evo-param-label">外群定根（可选）</span>
                  <select
                    aria-label="外群定根序列"
                    value={outgroup}
                    onChange={(e) => setOutgroup(e.target.value)}
                    disabled={!preview.records.length}
                  >
                    <option value="">无根树（不指定外群）</option>
                    {preview.records.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <label className="side-check">
              <input
                type="checkbox"
                checked={state.confirmed}
                onChange={(e) => patch({ confirmed: e.target.checked })}
              />
              {evolution
                ? '确认序列来自同一基因、同方向及可比区段。'
                : '已检查输入与来源；统计支持单条或多条 DNA。'}
            </label>
            <button className="primary side-run" disabled={!canRun} onClick={() => run(evolution)}>
              {busy ? '正在计算…' : evolution ? '运行比对与演化分析' : '运行序列统计'}
            </button>
            <dl className="method-table side-methods">
              <div>
                <dt>输入上限</dt>
                <dd>{evolution ? '3–16 条 / 每条 50–5,000 bp' : '1–32 条 / 每条 ≤20,000 bp'}</dd>
              </div>
              <div>
                <dt>方法</dt>
                <dd>
                  {evolution
                    ? `MAFFT → ${distanceModel.toUpperCase()} → ${outgroup ? '外群定根 NJ' : '无根 NJ'}`
                    : '长度、GC%、碱基计数与线粒体 ORF 质控（Table 2）'}
                </dd>
              </div>
              <div>
                <dt>归档</dt>
                <dd>输入、参数、软件版本及结果文件</dd>
              </div>
            </dl>
            <p className="side-note">
              {evolution
                ? '算法不能自动证明同源性。单基因树不等于完整物种树；无外群时不推断演化方向；节点数值为列重抽样 bootstrap 支持率。'
                : 'GC 分母只计 A/C/G/T，N 单独统计；碱基组成不能证明来源或测序质量。'}
            </p>
            <details className="side-details">
              <summary>已保存序列与归档项目</summary>
              <ProjectPicker
                value={activeProject?.id || ''}
                onChange={(project) => patch({ project })}
              />
              <SequenceLibrary onLoad={change} />
            </details>
          </aside>
        </fieldset>
      ) : (
        state.result && (
          <div className="scientific-stage research-primary">
            <div className="result-edit-entry">
              <button onClick={() => setTab('input')}>← 修改输入与参数</button>
            </div>
            <Results result={state.result} />
          </div>
        )
      )}
      {busy && (
        <p role="status" className="task-status">
          {busy}
        </p>
      )}
      {error && (
        <div role="alert" className="error">
          <strong>此次操作未完成</strong>
          <p>{error}</p>
        </div>
      )}
    </section>
  );
}
