export type ResearchMode = 'genome' | 'evolution' | 'simulation';
export type ArchiveTab = 'projects' | 'experiments' | 'comparisons' | 'record';
export type Route = {
  page: string;
  jobId: string | null;
  mode: ResearchMode | null;
  archiveTab: ArchiveTab | null;
};

// 5 个正交一级入口；历史旧链接（中央研究大厅、基因实验室、演化研究、序列分析、虚拟重建、研究工作台、研究成果）
// 全部保留自动兼容映射，确保论文附录与书签长期有效。
export const pages = ['总览', '恐龙档案馆', '分子实验', '统计分析', '研究档案'];

type LegacyTarget = {
  page: string;
  mode?: ResearchMode;
  archiveTab?: ArchiveTab;
};

const LEGACY: Record<string, LegacyTarget> = {
  中央研究大厅: { page: '总览' },
  基因实验室: { page: '分子实验', mode: 'genome' },
  演化研究: { page: '分子实验', mode: 'evolution' },
  序列分析: { page: '分子实验' },
  虚拟重建: { page: '分子实验', mode: 'simulation' },
  研究工作台: { page: '研究档案', archiveTab: 'projects' },
  研究成果: { page: '研究档案', archiveTab: 'experiments' },
};

const VALID_MODES = new Set<ResearchMode>(['genome', 'evolution', 'simulation']);
const VALID_TABS = new Set<ArchiveTab>(['projects', 'experiments', 'comparisons', 'record']);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function parseResearchHash(hash: string): Route {
  try {
    const [raw, query = ''] = hash.replace(/^#/, '').split('?');
    const name = decodeURIComponent(raw);
    const params = new URLSearchParams(query);
    const legacy = LEGACY[name];
    const page = legacy ? legacy.page : pages.includes(name) ? name : pages[0];

    const modeParam = params.get('mode') as ResearchMode | null;
    const mode: ResearchMode | null =
      page === '分子实验'
        ? (legacy?.mode ?? (modeParam && VALID_MODES.has(modeParam) ? modeParam : null))
        : null;

    const job = params.get('job');
    const jobId = page === '研究档案' && job && UUID.test(job) ? job : null;

    const tabParam = params.get('tab') as ArchiveTab | null;
    const archiveTab: ArchiveTab | null =
      page === '研究档案'
        ? jobId
          ? 'experiments'
          : tabParam && VALID_TABS.has(tabParam)
            ? tabParam
            : (legacy?.archiveTab ?? null)
        : null;

    return { page, jobId, mode, archiveTab };
  } catch {
    return { page: pages[0], jobId: null, mode: null, archiveTab: null };
  }
}

export function labHash(mode: ResearchMode): string {
  return '#分子实验?mode=' + mode;
}

export function archiveHash(tab?: ArchiveTab, jobId?: string): string {
  if (jobId) return '#研究档案?job=' + jobId;
  if (tab && tab !== 'experiments') return '#研究档案?tab=' + tab;
  return '#研究档案';
}
