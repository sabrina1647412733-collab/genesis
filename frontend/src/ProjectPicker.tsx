import { useEffect, useState } from 'react';
import { api } from './api';
import { useResearch } from './ResearchContext';
import type { Project } from './researchTypes';

// 单独成文件：避免从 ResearchArchive（整页）里连带加载
export default function ProjectPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { activate } = useResearch();
  const [projects, setProjects] = useState<Project[]>([]),
    [title, setTitle] = useState(''),
    [error, setError] = useState('');
  const load = () =>
    api('/api/projects')
      .then(setProjects)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  async function create() {
    try {
      const p = await api('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, description: 'GENESIS 研究项目' }),
      });
      setTitle('');
      await load();
      onChange(p.id);
      await activate(p.id);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="project-picker">
      <label>
        关联研究项目{' '}
        <select
          aria-label="研究项目"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            void activate(e.target.value);
          }}
        >
          <option value="">未分组</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </label>
      <label className="project-picker-new">
        新建研究项目{' '}
        <input
          aria-label="新研究项目名称"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="留空则按研究对象命名"
          maxLength={200}
        />
      </label>
      <button disabled={!title.trim()} onClick={create}>
        创建项目
      </button>
      {error && <p className="amber">{error}</p>}
    </div>
  );
}
