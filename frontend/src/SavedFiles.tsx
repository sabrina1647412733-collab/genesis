import { useEffect, useState } from 'react';
import { api } from './api';

// 单独成文件：成果页之外的页面（结果、报告）只用到它，不应连带加载整个成果页
export default function SavedFiles({ jobId }: { jobId: string }) {
  const [files, setFiles] = useState<
      { id: string; filename: string; kind: string; byte_size: number }[]
    >([]),
    [error, setError] = useState(''),
    [packing, setPacking] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    api('/api/artifacts?job_id=' + jobId)
      .then(setFiles)
      .catch((e) => setError(e.message));
  }, [jobId, revision]);
  async function pack() {
    setPacking(true);
    setError('');
    try {
      await api(`/api/jobs/${jobId}/bundle`, { method: 'POST' });
      setRevision((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPacking(false);
    }
  }
  async function upload(f: File) {
    try {
      const body = new FormData();
      body.append('file', f);
      await api(`/api/jobs/${jobId}/artifacts`, { method: 'POST', body });
      setRevision((n) => n + 1);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="panel">
      <label>已保存的成果文件</label>
      <div className="panel-title">
        <h2>实验成果文件</h2>
        <button disabled={packing} onClick={pack}>
          {packing ? '正在校验并打包…' : '生成完整实验归档 ZIP'}
        </button>
      </div>
      <p className="input-help">含原始 FASTA、结果、图表及哈希清单；生成后保留在此任务档案。</p>
      <div className="actions">
        {files.map((f) => (
          <a className="artifact-link" key={f.id} href={`/api/artifacts/${f.id}/download`}>
            {f.filename} ↓ <small>{f.byte_size.toLocaleString()} B</small>
          </a>
        ))}
      </div>
      <label>
        附加图表或报告（PNG / CSV / JSON / Markdown，≤5 MB）
        <input
          aria-label="保存研究成果文件"
          type="file"
          accept=".png,.csv,.json,.md"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              if (f.size > 5000000) setError('文件不能超过 5 MB');
              else void upload(f);
            }
            e.target.value = '';
          }}
        />
      </label>
      {error && (
        <p role="alert" className="amber">
          {error}
        </p>
      )}
    </div>
  );
}
