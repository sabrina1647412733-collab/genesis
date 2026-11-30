import { useEffect, useState } from 'react';
import { api } from './api';
import { useResearch, type ResearchProject } from './ResearchContext';
import ResearchDrawer from './ResearchDrawer';

type RecentJob = { id: string; algorithm: string; status: string; created_at: string };
const METHODS: Record<string, string> = {
  statistics: '序列分析',
  evolution: '比对与演化',
  reconstruction: '损伤模拟',
};
const STATUS: Record<string, string> = {
  completed: '已完成',
  pending: '待运行',
  running: '计算中',
  failed: '失败',
  interrupted: '已中断',
};
import { archiveHash, labHash } from './navigation';

type Species = { id: string; common_name: string; scientific_name: string };
export default function ResearchWorkspace({
  navigateHash,
  onOpenExperiments,
  embedded = false,
}: {
  navigateHash: (hash: string) => void;
  onOpenExperiments?: () => void;
  embedded?: boolean;
}) {
  const { project, activate, loading } = useResearch();
  const [projects, setProjects] = useState<ResearchProject[]>([]),
    [species, setSpecies] = useState<Species[]>([]);
  const [drawer, setDrawer] = useState<'create' | 'switch' | null>(null);
  const [recent, setRecent] = useState<RecentJob[] | null>(null),
    [counts, setCounts] = useState<ResearchProject['job_counts']>(undefined),
    [historyError, setHistoryError] = useState('');
  const [manual, setManual] = useState(false),
    [speciesId, setSpeciesId] = useState(''),
    [title, setTitle] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    common_name: '',
    scientific_name: '',
    evolutionary_period: '',
    taxonomy: '',
    notes: '',
  });
  useEffect(() => {
    Promise.all([api('/api/projects'), api('/api/species?non_avian=true&limit=200')])
      .then(([p, s]) => {
        setProjects(p);
        setSpecies(s);
      })
      .catch((e) => setError(e.message));
  }, []);
  // 新建项目时默认沿用「当前研究对象」；没有当前项目就不预选，逼用户明确选择，避免误绑第一条。
  useEffect(() => {
    if (drawer === 'create') setSpeciesId(project?.species_id || '');
  }, [drawer, project?.id]);
  useEffect(() => {
    setRecent(null);
    setCounts(undefined);
    setHistoryError('');
    if (!project) return;
    const controller = new AbortController();
    Promise.all([
      api('/api/jobs?limit=5&project_id=' + project.id, { signal: controller.signal }),
      api('/api/projects/' + project.id, { signal: controller.signal }),
    ])
      .then(([jobs, detail]) => {
        setRecent(jobs);
        setCounts(detail.job_counts);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setHistoryError(e.message);
      });
    return () => controller.abort();
  }, [project?.id]);
  async function create() {
    setBusy(true);
    setError('');
    try {
      const p = await api('/api/projects/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim() || undefined,
          ...(manual ? { manual_subject: form } : { species_id: speciesId }),
        }),
      });
      setProjects((rows) => [p, ...rows]);
      await activate(p.id);
      setTitle('');
      setDrawer(null);
      if (manual) {
        setSpecies((rows) => [{ id: p.species_id, ...form }, ...rows]);
        setForm({
          common_name: '',
          scientific_name: '',
          evolutionary_period: '',
          taxonomy: '',
          notes: '',
        });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    try {
      const record = await api('/api/projects/' + project!.id + '/record');
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'genesis-project-' + project!.id + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const s = project?.subject_snapshot;
  return (
    <section
      className={embedded ? 'unified-workspace unified-workspace-embedded' : 'unified-workspace'}
    >
      <div className="workspace-toolbar">
        <span>{embedded ? '当前研究项目' : '研究工作台'}</span>
        <div>
          <button
            disabled={loading || busy}
            onClick={() => {
              setError('');
              setDrawer('switch');
            }}
          >
            切换项目
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setError('');
              setDrawer('create');
            }}
          >
            新建研究 +
          </button>
        </div>
      </div>
      {project ? (
        <>
          <div className="workspace-overview">
            <section className="research-subject" aria-label="研究对象">
              <span
                className={`subject-evidence ${s?.verification === 'USER_UNVERIFIED' ? 'unverified' : ''}`}
              >
                {s?.verification === 'USER_UNVERIFIED'
                  ? '用户录入 · 未核验'
                  : s?.scientific_name
                    ? '化石与分类资料 · 引用前需核验'
                    : '通用研究项目 · 未设置研究对象'}
              </span>
              <h1>{s?.common_name || project.title}</h1>
              {s?.scientific_name && <p className="subject-latin">{s.scientific_name}</p>}
              <p className="subject-project-name">{project.title}</p>
              <dl className="subject-facts">
                <div>
                  <dt>地质时期</dt>
                  <dd>{s?.evolutionary_period || '未填写'}</dd>
                </div>
                <div>
                  <dt>分类</dt>
                  <dd>{s?.taxonomy || '未填写'}</dd>
                </div>
              </dl>
              <details className="subject-notes">
                <summary>研究备注与资料出处</summary>
                <p>{s?.notes || project.description || '暂无备注'}</p>
                {s?.source && (
                  <p>
                    资料来源：{s.source.name}
                    {s.source.url.startsWith('https://') && (
                      <>
                        {' '}
                        ·{' '}
                        <a href={s.source.url} target="_blank" rel="noreferrer">
                          查看原文
                        </a>
                      </>
                    )}
                  </p>
                )}
              </details>
              <p className="research-boundary">
                研究对象用于组织实验。DNA
                输入来自明确选择的现代参考序列或用户文件，损伤实验属于教学模拟。
              </p>
            </section>
            <section className="workspace-activity" aria-label="最近实验">
              <div className="activity-heading">
                <h2>最近实验</h2>
                <button
                  onClick={() =>
                    onOpenExperiments ? onOpenExperiments() : navigateHash(archiveHash())
                  }
                >
                  全部记录
                </button>
              </div>
              {historyError ? (
                <p role="alert" className="error">
                  {historyError}
                </p>
              ) : recent === null ? (
                <p role="status">正在读取研究记录…</p>
              ) : recent.length ? (
                <ol>
                  {recent.slice(0, 4).map((j) => (
                    <li key={j.id}>
                      <a href={archiveHash('experiments', j.id)}>
                        <time>
                          {new Date(j.created_at).toLocaleDateString('zh-CN')}
                          <small>
                            {new Date(j.created_at).toLocaleTimeString('zh-CN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </small>
                        </time>
                        <span>
                          {METHODS[j.algorithm] || j.algorithm}
                          <code>{j.id.slice(0, 8)}</code>
                        </span>
                        <span className={`activity-status ${j.status}`}>
                          {STATUS[j.status] || j.status}
                        </span>
                      </a>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="activity-empty">
                  <h3>开始第一份实验记录</h3>
                  <p>选择下方研究方法，加载有来源的序列后运行。输入、参数和结果会一起保存。</p>
                  <button onClick={() => navigateHash(labHash('genome'))}>进入分子实验</button>
                </div>
              )}
            </section>
          </div>
          <nav className="research-methods" aria-label="研究方法">
            <span>开展研究</span>
            <a href={labHash('genome')}>序列统计</a>
            <a href={labHash('evolution')}>比对与演化</a>
            <a href={labHash('simulation')}>损伤模拟</a>
            <a href={archiveHash('experiments')}>实验记录</a>
          </nav>
          <p className="workspace-record-counts">
            {counts
              ? ['statistics', 'evolution', 'reconstruction']
                  .map(
                    (method, i) =>
                      `${['统计', '演化', '模拟'][i]} ${counts.filter((c) => c.algorithm === method).reduce((n, c) => n + c.count, 0)} 条`,
                  )
                  .join(' / ')
              : '正在读取项目实验计数…'}
          </p>
          <div className="workspace-footer">
            <span>研究对象、实验输入与数据来源分别留档</span>
            <button onClick={download}>导出综合研究记录 JSON ↓</button>
          </div>
        </>
      ) : (
        <div className="workspace-welcome">
          <p className="subject-evidence">恐龙资料 / 现代序列 / 模拟研究</p>
          {embedded ? <h2>选择研究对象，继续实验。</h2> : <h1>选择研究对象，继续实验。</h1>}
          <p>从已有恐龙档案开始，或录入一个未核验对象。已保存的项目可以随时继续。</p>
          <div>
            <button className="primary" onClick={() => setDrawer('create')}>
              开始新研究
            </button>
            <button onClick={() => setDrawer('switch')}>打开已保存项目</button>
            <button onClick={() => navigateHash('#恐龙档案馆')}>浏览恐龙档案</button>
          </div>
        </div>
      )}
      {error && !drawer && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {drawer && (
        <ResearchDrawer
          title={drawer === 'switch' ? '继续研究' : '创建研究项目'}
          busy={busy}
          onClose={() => setDrawer(null)}
        >
          {drawer === 'switch' ? (
            <>
              <p>选择一个已保存的研究项目，恢复它的研究对象与实验记录。</p>
              <label className="field-block">
                研究项目
                <select
                  autoFocus
                  aria-label="打开研究项目"
                  disabled={loading || busy}
                  value={project?.id || ''}
                  onChange={async (e) => {
                    const id = e.target.value;
                    await activate(id);
                    setDrawer(null);
                  }}
                >
                  <option value="">选择研究项目</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} / {p.subject_snapshot?.scientific_name || '通用项目'}
                    </option>
                  ))}
                </select>
              </label>
              <button onClick={() => setDrawer('create')}>创建另一个研究项目</button>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <fieldset disabled={busy}>
                <label className="field-block">
                  项目名称（可选）
                  <input
                    autoFocus
                    aria-label="研究项目名称"
                    value={title}
                    maxLength={200}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="留空时按研究对象命名"
                  />
                </label>
                <div className="workspace-switch">
                  <button
                    type="button"
                    className={!manual ? 'active' : ''}
                    aria-pressed={!manual}
                    onClick={() => setManual(false)}
                  >
                    已有恐龙
                  </button>
                  <button
                    type="button"
                    className={manual ? 'active' : ''}
                    aria-pressed={manual}
                    onClick={() => setManual(true)}
                  >
                    手动录入 · 未核验
                  </button>
                </div>
                {manual ? (
                  <div className="manual-subject-form">
                    {(
                      [
                        ['common_name', '名称'],
                        ['scientific_name', '学名'],
                        ['evolutionary_period', '时期'],
                        ['taxonomy', '分类'],
                        ['notes', '备注（可选）'],
                      ] as const
                    ).map(([key, label]) => (
                      <label className="field-block" key={key}>
                        {label}
                        <input
                          aria-label={'手动录入' + label}
                          value={form[key]}
                          required={key !== 'notes'}
                          maxLength={
                            key === 'notes'
                              ? 10000
                              : key === 'scientific_name'
                                ? 200
                                : key === 'common_name'
                                  ? 120
                                  : key === 'taxonomy'
                                    ? 500
                                    : 100
                          }
                          onChange={(e) => setForm((v) => ({ ...v, [key]: e.target.value }))}
                        />
                      </label>
                    ))}
                    <p className="micro-note">
                      手动资料标记为未核验，不自动确认分类或添加 DNA
                      证据。学名重名时拒绝覆盖原档案。
                    </p>
                  </div>
                ) : (
                  <label className="field-block">
                    研究对象
                    <select
                      aria-label="选择已有恐龙"
                      value={speciesId}
                      onChange={(e) => setSpeciesId(e.target.value)}
                    >
                      {species.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.common_name} / {s.scientific_name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="submit"
                  className="primary"
                  disabled={
                    busy ||
                    loading ||
                    (manual
                      ? !form.common_name.trim() ||
                        !form.scientific_name.trim() ||
                        !form.evolutionary_period.trim() ||
                        !form.taxonomy.trim()
                      : !speciesId)
                  }
                >
                  {busy ? '正在保存…' : '创建并进入研究项目'}
                </button>
              </fieldset>
            </form>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </ResearchDrawer>
      )}
    </section>
  );
}
