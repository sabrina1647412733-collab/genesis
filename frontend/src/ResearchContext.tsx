import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from './api';

export type ResearchProject = {
  id: string;
  title: string;
  description: string;
  species_id: string | null;
  subject_snapshot: {
    scientific_name?: string;
    common_name?: string;
    evolutionary_period?: string;
    taxonomy?: string;
    notes?: string;
    verification?: string;
    source?: { name: string; url: string };
    dna_evidence?: string;
  };
  created_at: string;
  job_counts?: { algorithm: string; status: string; count: number }[];
};
const KEY = 'genesis.active-research-project';
const ResearchContext = createContext<{
  project: ResearchProject | null;
  loading: boolean;
  error: string;
  activate: (id: string) => Promise<void>;
}>({ project: null, loading: false, error: '', activate: async () => {} });
export function ResearchProvider({ children }: { children: ReactNode }) {
  const [project, setProject] = useState<ResearchProject | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const request = useRef(0);
  const activate = useCallback(async (id: string) => {
    const token = ++request.current;
    setLoading(true);
    setError('');
    try {
      const value = id ? await api('/api/projects/' + id) : null;
      if (token !== request.current) return;
      setProject(value);
      try {
        if (id) localStorage.setItem(KEY, id);
        else localStorage.removeItem(KEY);
      } catch {
        /* DB remains authoritative when storage is unavailable. */
      }
    } catch (e) {
      if (token === request.current) setError((e as Error).message);
    } finally {
      if (token === request.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    let id = '';
    try {
      id = localStorage.getItem(KEY) || '';
    } catch {}
    void activate(id);
  }, [activate]);
  return (
    <ResearchContext.Provider value={{ project, loading, error, activate }}>
      {children}
    </ResearchContext.Provider>
  );
}
export const useResearch = () => useContext(ResearchContext);
export function ResearchContextBar({ open }: { open: () => void }) {
  const { project, loading, error } = useResearch();
  const s = project?.subject_snapshot;
  return (
    <div className="research-context-bar" role="region" aria-label="当前研究项目">
      <div>
        <span>当前研究</span>
        <strong>{loading ? '正在恢复…' : project?.title || '未选择项目'}</strong>
        {s?.scientific_name && <small>{s.scientific_name}</small>}
        {s?.verification === 'USER_UNVERIFIED' && <span className="unverified">未核验</span>}
      </div>
      <details className="context-evidence">
        <summary>研究对象 ≠ DNA 来源</summary>
        <p>
          项目中的恐龙用于组织研究。实际 DNA
          来源见每次实验；鸟类序列、用户输入和假设性损伤模拟分别保留证据身份。
        </p>
      </details>
      <button onClick={open}>统一研究工作台 ↗</button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
