import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import Results from './Results';
import type { Result } from './types';
import { api } from './api';
import { useResearch } from './ResearchContext';
import ComparisonHistory from './ComparisonHistory';
import ProjectPicker from './ProjectPicker';
import SavedFiles from './SavedFiles';
import type { Project, Job } from './researchTypes';
import { archiveHash, labHash, type ArchiveTab } from './navigation';
const ResearchWorkspace = lazy(() => import('./ResearchWorkspace'));
export type { Project, Job } from './researchTypes';
const ALGORITHM_LABEL: Record<string, string> = {
  statistics: '序列统计',
  evolution: '比对与演化',
  reconstruction: '模拟重建',
};
const STATUS_LABEL: Record<string, string> = {
  pending: '等待运行',
  running: '运行中',
  completed: '已完成',
  failed: '失败',
  interrupted: '已中断',
};
type OpenedJob = {
  id: string;
  project_id: string | null;
  parameters: Record<string, unknown>;
  artifacts: { id: string; filename: string; byte_size: number; kind: string }[];
};
export default function ResearchArchive({
  initialJobId = null,
  initialTab = null,
  navigateHash = (hash: string) => {
    location.hash = hash.replace(/^#/, '');
  },
}: {
  initialJobId?: string | null;
  initialTab?: ArchiveTab | null;
  navigateHash?: (hash: string) => void;
}) {
  const { project: activeProject, loading: projectLoading } = useResearch();
  const openedRef = useRef<HTMLDivElement>(null),
    deepRequest = useRef<string | null>(null),
    selectionRequest = useRef(0);
  const [archiveView, setArchiveView] = useState<ArchiveTab>(initialTab || 'experiments');
  useEffect(() => {
    if (initialTab) setArchiveView(initialTab);
  }, [initialTab]);
  const [jobs, setJobs] = useState<Job[]>([]),
    [project, setProject] = useState(activeProject?.id || ''),
    [algorithm, setAlgorithm] = useState(''),
    [status, setStatus] = useState(''),
    [q, setQ] = useState(''),
    [page, setPage] = useState(0);
  const [result, setResult] = useState<Result | null>(null),
    [detail, setDetail] = useState<OpenedJob | null>(null),
    [openedFrom, setOpenedFrom] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0),
    [hasMore, setHasMore] = useState(false);
  const [recordInfo, setRecordInfo] = useState<{
    title: string;
    created_at: string;
    job_counts: { algorithm: string; status: string; count: number }[];
  } | null>(null);
  useEffect(() => {
    if (result) {
      openedRef.current?.focus({ preventScroll: true });
      openedRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [openedFrom]);
  useEffect(() => {
    const abort = new AbortController();
    setBusy(true);
    setError('');
    const params = new URLSearchParams({ limit: '31', offset: String(page * 30) });
    if (project) params.set('project_id', project);
    if (algorithm) params.set('algorithm', algorithm);
    if (status) params.set('status', status);
    if (q.trim()) params.set('q', q.trim().replaceAll('/', '-'));
    api('/api/jobs?' + params, { signal: abort.signal })
      .then((d) => {
        if (!abort.signal.aborted) {
          setHasMore(d.length > 30);
          setJobs(d.slice(0, 30));
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setBusy(false);
      });
    return () => abort.abort();
  }, [project, algorithm, status, q, page, revision]);
  const close = () => {
    selectionRequest.current++;
    setResult(null);
    setDetail(null);
    setOpenedFrom('');
  };
  const filter = (kind: string, value: string) => {
    setPage(0);
    close();
    if (kind === 'algorithm') setAlgorithm(value);
    if (kind === 'status') setStatus(value);
    if (kind === 'project') setProject(value);
    if (kind === 'q') setQ(value);
  };
  useEffect(() => {
    filter('project', activeProject?.id || '');
  }, [activeProject?.id]);
  useEffect(() => {
    setRecordInfo(null);
    if (archiveView !== 'record' || !project) return;
    const abort = new AbortController();
    api('/api/projects/' + project, { signal: abort.signal })
      .then(setRecordInfo)
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [archiveView, project, revision]);
  async function openJob(id: string) {
    const token = ++selectionRequest.current;
    try {
      setBusy(true);
      setError('');
      const d = await api('/api/jobs/' + id);
      if (!d.result) throw Error(d.error || '任务尚无结果');
      if (token !== selectionRequest.current) return;
      setResult(d.result);
      setOpenedFrom(id);
      setDetail(d);
      setArchiveView('experiments');
    } catch (e) {
      if (token === selectionRequest.current) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!projectLoading && initialJobId && deepRequest.current !== initialJobId) {
      deepRequest.current = initialJobId;
      void openJob(initialJobId);
    }
  }, [initialJobId, projectLoading]);
  async function run(job: Job) {
    try {
      setBusy(true);
      setError('');
      await api(`/api/jobs/${job.id}/run`, { method: 'POST' });
      await openJob(job.id);
      setRevision((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
      setRevision((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }
  if (result && detail)
    return (
      <section className="studio-page archive-reading">
        <div className="opened-result" ref={openedRef} tabIndex={-1} aria-label="已打开的实验结果">
          <div className="studio-viewbar">
            <button onClick={close}>返回实验记录</button>
            <span>
              任务 <code>{openedFrom.slice(0, 8)}</code>
            </span>
          </div>
          <div className="scientific-stage research-primary">
            <Results key={openedFrom} result={result} />
          </div>
          <details className="studio-advanced">
            <summary>实际运行参数与任务归属</summary>
            <p>项目 ID：{detail.project_id || '未分组'}</p>
            <pre>{JSON.stringify(detail.parameters, null, 2)}</pre>
          </details>
        </div>
      </section>
    );
  return (
    <section className="studio-page journal-studio">
      <div className="research-heading">
        <div>
          <h1>研究档案</h1>
          <p>管理研究项目，按项目查看历史实验、条件对比与完整综合记录。</p>
        </div>
        <span className="evidence-label">输入、方法与结果可追溯</span>
      </div>
      <div className="studio-viewbar">
        <div className="workspace-switch" aria-label="研究档案视图">
          {(
            [
              ['experiments', '实验记录'],
              ['projects', '项目管理'],
              ['comparisons', '对比实验'],
              ['record', '综合记录'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              className={archiveView === id ? 'active' : ''}
              aria-pressed={archiveView === id}
              onClick={() => {
                setArchiveView(id);
                history.replaceState(null, '', archiveHash(id));
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {archiveView !== 'projects' && (
          <button disabled={busy} onClick={() => setRevision((n) => n + 1)}>
            刷新记录
          </button>
        )}
      </div>
      {archiveView === 'projects' ? (
        <Suspense
          fallback={
            <div className="page-loading" role="status">
              正在载入项目管理…
            </div>
          }
        >
          <ResearchWorkspace
            embedded
            navigateHash={navigateHash}
            onOpenExperiments={() => {
              setArchiveView('experiments');
              history.replaceState(null, '', archiveHash('experiments'));
            }}
          />
        </Suspense>
      ) : (
        <>
          <details className="studio-advanced project-archive-switch">
            <summary>{activeProject?.title || '全部项目'} · 切换归档项目</summary>
            <ProjectPicker value={project} onChange={(id) => filter('project', id)} />
          </details>
          {busy && (
            <p role="status" className="source-caption">
              正在读取或运行任务…
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {archiveView === 'comparisons' ? (
            <ComparisonHistory projectId={project} revision={revision} />
          ) : archiveView === 'record' ? (
            <section className="project-record-view">
              <h2>{recordInfo?.title || '项目综合记录'}</h2>
              {project ? (
                <>
                  <p>{activeProject?.subject_snapshot.scientific_name || '通用研究项目'}</p>
                  <dl className="record-facts">
                    <div>
                      <dt>实验记录</dt>
                      <dd>
                        {recordInfo
                          ? recordInfo.job_counts.reduce((n, c) => n + c.count, 0) + ' 条'
                          : '正在读取…'}
                      </dd>
                    </div>
                    <div>
                      <dt>资料身份</dt>
                      <dd>
                        {activeProject?.subject_snapshot.verification === 'USER_UNVERIFIED'
                          ? '用户录入 · 未核验'
                          : activeProject?.subject_snapshot.scientific_name
                            ? '来源目录 · 引用前需核验'
                            : '未设置研究对象'}
                      </dd>
                    </div>
                    <div>
                      <dt>项目创建</dt>
                      <dd>
                        {recordInfo
                          ? new Date(recordInfo.created_at).toLocaleString('zh-CN')
                          : '正在读取…'}
                      </dd>
                    </div>
                  </dl>
                  <p>
                    综合 JSON
                    包含资料快照、实际实验结果、参数、数据来源、随机种子、运行时间和成果文件清单。
                  </p>
                  <a
                    className="record-export"
                    href={`/api/projects/${project}/record`}
                    download={`genesis-project-${project}.json`}
                  >
                    导出综合研究记录 JSON ↓
                  </a>
                  <p className="scientific-boundary">
                    科研文件可从各任务单独下载。研究对象与 DNA
                    来源分别留档，模拟结果不会标记为真实测序。
                  </p>
                </>
              ) : (
                <p>先在上方选择一个研究项目，才能读取和导出综合记录。</p>
              )}
            </section>
          ) : (
            <>
              <div className="journal-toolbar">
                <label className="journal-search">
                  查找实验
                  <input
                    aria-label="搜索任务"
                    placeholder="任务编号或日期，如 2026-11-06"
                    value={q}
                    onChange={(e) => filter('q', e.target.value)}
                  />
                </label>
                <label>
                  方法
                  <select
                    aria-label="筛选实验类型"
                    value={algorithm}
                    onChange={(e) => filter('algorithm', e.target.value)}
                  >
                    <option value="">全部实验</option>
                    {Object.entries(ALGORITHM_LABEL).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  状态
                  <select
                    aria-label="筛选实验状态"
                    value={status}
                    onChange={(e) => filter('status', e.target.value)}
                  >
                    <option value="">全部状态</option>
                    {Object.entries(STATUS_LABEL).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="scroll journal-table">
                <table>
                  <thead>
                    <tr>
                      <th>实验编号</th>
                      <th>方法</th>
                      <th>状态</th>
                      <th>创建时间</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((j) => (
                      <tr key={j.id}>
                        <td>
                          <code title={j.id}>{j.id.slice(0, 8)}</code>
                        </td>
                        <td>
                          {ALGORITHM_LABEL[j.algorithm] || j.algorithm}
                          {j.comparison_id && <small className="journal-batch">对比子任务</small>}
                        </td>
                        <td>
                          <span className={`status-pill ${j.status}`}>
                            {STATUS_LABEL[j.status] || j.status}
                          </span>
                          {j.error && (
                            <details>
                              <summary>错误记录</summary>
                              <p className="amber">{j.error}</p>
                            </details>
                          )}
                        </td>
                        <td>{new Date(j.created_at).toLocaleString('zh-CN')}</td>
                        <td>
                          {j.status === 'completed' ? (
                            <button disabled={busy} onClick={() => openJob(j.id)}>
                              打开结果 ↗
                            </button>
                          ) : j.status === 'pending' && !j.comparison_id ? (
                            <button disabled={busy} onClick={() => run(j)}>
                              运行已保存任务
                            </button>
                          ) : j.comparison_id ? (
                            <button onClick={() => setArchiveView('comparisons')}>
                              查看对比批次
                            </button>
                          ) : (
                            <span className="muted">输入已保留</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!busy && !error && !jobs.length && (
                <div className="journal-empty">
                  <h2>当前条件下没有实验</h2>
                  <p>调整筛选，或到分子实验加载参考数据开始计算。</p>
                  <a href={labHash('genome')}>进入分子实验</a>
                </div>
              )}
              <div className="history-pagination">
                <button disabled={busy || page === 0} onClick={() => setPage((p) => p - 1)}>
                  上一页
                </button>
                <span>
                  第 {page + 1} 页 · 本页 {jobs.length} 项
                </span>
                <button disabled={busy || !hasMore} onClick={() => setPage((p) => p + 1)}>
                  下一页
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
