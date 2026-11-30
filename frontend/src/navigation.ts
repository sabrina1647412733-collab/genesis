export type ResearchMode = 'genome' | 'evolution';
export type Route = { page: string; jobId: string | null; mode: ResearchMode | null };

// 基因实验室与演化研究原本是两个一级入口、共用同一套输入与项目，已合并为「序列分析」一页，
// 用页内的分析类型切换；旧链接仍然可用（见 LEGACY）。
export const pages = [
  '中央研究大厅',
  '序列分析',
  '恐龙档案馆',
  '虚拟重建',
  '研究成果',
  '研究工作台',
  '统计分析',
];

const LEGACY: Record<string, { page: string; mode: ResearchMode }> = {
  基因实验室: { page: '序列分析', mode: 'genome' },
  演化研究: { page: '序列分析', mode: 'evolution' },
};

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function parseResearchHash(hash: string): Route {
  try {
    const [raw, query = ''] = hash.replace(/^#/, '').split('?');
    const name = decodeURIComponent(raw);
    const params = new URLSearchParams(query);
    const legacy = LEGACY[name];
    const page = legacy ? legacy.page : pages.includes(name) ? name : pages[0];
    const modeParam = params.get('mode');
    const mode: ResearchMode | null = legacy
      ? legacy.mode
      : modeParam === 'evolution' || modeParam === 'genome'
        ? modeParam
        : null;
    const job = params.get('job');
    const jobId = page === '研究成果' && job && UUID.test(job) ? job : null;
    return { page, jobId, mode };
  } catch {
    return { page: pages[0], jobId: null, mode: null };
  }
}

export function labHash(mode: ResearchMode): string {
  return '#序列分析?mode=' + mode;
}
