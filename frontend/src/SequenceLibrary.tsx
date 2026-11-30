import { useEffect, useState } from 'react';
import { api } from './api';
type Sequence = {
  id: string;
  label: string;
  gene_name: string | null;
  accession: string | null;
  accession_version: number | null;
  sequence_length: number;
  evidence_type: string;
};
export default function SequenceLibrary({ onLoad }: { onLoad: (text: string) => void }) {
  const [rows, setRows] = useState<Sequence[]>([]),
    [q, setQ] = useState(''),
    [gene, setGene] = useState(''),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const p = new URLSearchParams({ q });
    if (gene) p.set('gene', gene);
    api('/api/sequences?' + p)
      .then(setRows)
      .catch((e) => setError(e.message));
  }, [q, gene, revision]);
  async function load(id: string) {
    try {
      const s = await api('/api/sequences/' + id);
      onLoad(`>${s.label}\n${s.bases}\n`);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <details className="panel">
      <summary>已保存的序列</summary>
      <div className="actions">
        <input
          aria-label="查询已保存序列"
          placeholder="序列标题筛选"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <input
          aria-label="基因名称筛选"
          placeholder="基因名称，如 COX1"
          value={gene}
          onChange={(e) => setGene(e.target.value)}
        />
        <button onClick={() => setRevision((n) => n + 1)}>刷新序列库</button>
      </div>
      {error && <p className="amber">{error}</p>}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>序列</th>
              <th>基因 / accession</th>
              <th>长度</th>
              <th>证据</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td>{s.label}</td>
                <td>
                  {s.gene_name || '未标注'} /{' '}
                  {s.accession ? `${s.accession}.${s.accession_version}` : '来源未核验'}
                </td>
                <td>{s.sequence_length}</td>
                <td>{s.evidence_type}</td>
                <td>
                  <button onClick={() => load(s.id)}>载入单条序列</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
