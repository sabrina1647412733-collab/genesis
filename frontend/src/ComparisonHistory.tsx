import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import ComparisonResults, { type Comparison } from './ComparisonResults';
type Header = Omit<Comparison, 'runs'>;
export default function ComparisonHistory({
  projectId,
  revision,
}: {
  projectId: string;
  revision: number;
}) {
  const [rows, setRows] = useState<Header[]>([]),
    [selected, setSelected] = useState<Comparison | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  const resultRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selected) {
      resultRef.current?.focus({ preventScroll: true });
      resultRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [selected?.id]);
  useEffect(() => {
    const abort = new AbortController();
    setSelected(null);
    setError('');
    api('/api/comparisons?limit=100' + (projectId ? '&project_id=' + projectId : ''), {
      signal: abort.signal,
    })
      .then(setRows)
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [projectId, revision, reload]);
  async function open(id: string, run = false) {
    setBusy(true);
    setError('');
    try {
      const data = await api(
        '/api/comparisons/' + id + (run ? '/run' : ''),
        run ? { method: 'POST' } : undefined,
      );
      if (run) setRows((rows) => rows.map((row) => (row.id === id ? data : row)));
      setSelected(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (selected)
    return (
      <section
        className="comparison-history comparison-reading"
        ref={resultRef}
        tabIndex={-1}
        aria-label="已打开的对比结果"
      >
        <button onClick={() => setSelected(null)}>← 返回对比实验列表</button>
        <ComparisonResults key={selected.id} comparison={selected} />
      </section>
    );
  return (
    <section className="comparison-history">
      <div className="panel-title">
        <h2>已保存的对比实验</h2>
        <button disabled={busy} onClick={() => setReload((n) => n + 1)}>
          刷新对比
        </button>
      </div>
      <p className="micro-note">
        对比批次包含独立子任务，完整记录条件、重复次数、真实随机种子及汇总；这里只展示最近 100 批。
      </p>
      {!rows.length && !error && <p className="micro-note">此项目下尚无对比实验。</p>}
      {rows.map((c) => (
        <div className="comparison-run" key={c.id}>
          <span>
            <code>{c.id.slice(0, 8)}</code> · {new Date(c.created_at).toLocaleString('zh-CN')} ·{' '}
            {c.parameters.conditions.length} 组 × {c.parameters.repeats} 次 · {c.status}
          </span>
          <button disabled={busy} onClick={() => open(c.id)}>
            查看对比
          </button>
          {c.status === 'pending' && (
            <button disabled={busy} onClick={() => open(c.id, true)}>
              运行已保存批次
            </button>
          )}
        </div>
      ))}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
