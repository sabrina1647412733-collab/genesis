import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import SpeciesPhoto, { hasSpeciesPhoto, speciesPhotoRank } from './SpeciesPhoto';
import CladeDrawing from './CladeDrawing';
import museumReferences from './data/museum-references.json';
const ExhibitViewer = lazy(() => import('./ExhibitViewer'));

import './styles/archive.css';
import { api } from './api';
import { useResearch } from './ResearchContext';
import ResearchDrawer from './ResearchDrawer';

type Species = {
  id: string;
  scientific_name: string;
  common_name: string;
  taxonomy: string;
  evolutionary_period: string | null;
  region: string | null;
  dna_evidence: string;
  research_notes: string;
  description: string;
  taxon_rank: string;
  clade: string | null;
  image_status: string;
  uncertainty: string;
  source: { name: string; url: string; kind?: string } | null;
};
const CLADES = ['兽脚类', '蜥脚形类', '鸟脚类', '角龙类', '剑龙类', '甲龙类', '肿头龙类'];
const PERIOD_ORDER = [
  '三叠纪晚期',
  '侏罗纪早期',
  '侏罗纪中期',
  '侏罗纪晚期',
  '白垩纪早期',
  '白垩纪晚期',
];
const RANK_LABEL: Record<string, string> = { genus: '属级', species: '种级' };

export default function Archive({ openResearch }: { openResearch?: () => void }) {
  const { activate } = useResearch();
  const [starting, setStarting] = useState(false);
  async function start(id: string) {
    setStarting(true);
    try {
      const p = await api('/api/projects/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ species_id: id }),
      });
      await activate(p.id);
      openResearch?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  }
  const [directory, setDirectory] = useState(false);
  const [view, setView] = useState<'photo' | 'drawing' | 'model'>('photo');
  const [q, setQ] = useState('');
  const [clade, setClade] = useState('全部');
  const [period, setPeriod] = useState('全部');
  const [region, setRegion] = useState('全部');
  const [rank, setRank] = useState('全部');
  const [selected, setSelected] = useState<string | null>(null);
  const [rows, setRows] = useState<Species[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    setBusy(true);
    setError('');
    fetch('/api/species?non_avian=true&limit=200', { signal: abort.signal })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.detail || '物种数据库不可用');
        setRows(d);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : '档案暂时不可用');
      })
      .finally(() => {
        if (!abort.signal.aborted) setBusy(false);
      });
    return () => abort.abort();
  }, [retry]);

  const regions = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((r) => {
      if (r.region) counts.set(r.region, (counts.get(r.region) || 0) + 1);
    });
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
      .map(([name]) => name);
  }, [rows]);
  const periods = useMemo(() => {
    const present = new Set(rows.map((r) => r.evolutionary_period).filter(Boolean) as string[]);
    return PERIOD_ORDER.filter((p) => present.has(p));
  }, [rows]);
  const cladeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((r) => {
      if (r.clade) counts.set(r.clade, (counts.get(r.clade) || 0) + 1);
    });
    return counts;
  }, [rows]);
  const rankCounts = useMemo(() => {
    const counts = { genus: 0, species: 0 };
    rows.forEach((r) => {
      if (r.taxon_rank === 'genus') counts.genus += 1;
      else counts.species += 1;
    });
    return counts;
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const matched = rows.filter((r) => {
      if (clade !== '全部' && r.clade !== clade) return false;
      if (period !== '全部' && r.evolutionary_period !== period) return false;
      if (region !== '全部' && r.region !== region) return false;
      if (rank !== '全部' && r.taxon_rank !== rank) return false;
      if (!needle) return true;
      return [r.scientific_name, r.common_name, r.taxonomy, r.region, r.description]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
    return [...matched].sort(
      (a, b) => speciesPhotoRank(b.scientific_name) - speciesPhotoRank(a.scientific_name),
    );
  }, [rows, q, clade, period, region, rank]);

  const photoCount = useMemo(
    () => filtered.filter((r) => hasSpeciesPhoto(r.scientific_name)).length,
    [filtered],
  );

  useEffect(() => {
    if (!filtered.length) {
      setSelected(null);
      return;
    }
    if (!filtered.some((r) => r.id === selected)) setSelected(filtered[0].id);
  }, [filtered, selected]);

  useEffect(() => {
    setView('photo');
  }, [selected]);
  const current = filtered.find((r) => r.id === selected) || null;
  const museum = current
    ? museumReferences.find((r) => r.genus === current.scientific_name.split(' ')[0])
    : null;
  const activeFilters =
    [clade, period, region, rank].filter((v) => v !== '全部').length + (q.trim() ? 1 : 0);
  const reset = () => {
    setQ('');
    setClade('全部');
    setPeriod('全部');
    setRegion('全部');
    setRank('全部');
  };

  return (
    <section className="studio-page exhibit-studio">
      <div className="research-heading">
        <div>
          <h1>恐龙档案馆</h1>
          <p>从化石与形态资料理解研究对象，资料来源和不确定性随档案保留。</p>
        </div>
        <span className="evidence-label">无可靠直接恐龙 DNA</span>
      </div>
      <div className="exhibit-directory-line">
        <span>
          {busy
            ? '正在读取物种档案…'
            : `${rows.length} 条档案 · ${filtered.length} 条匹配${photoCount > 0 ? ` · ${photoCount} 条含标本影像` : ''}`}
          {activeFilters > 0 && ` · 已应用 ${activeFilters} 项筛选`}
        </span>
        <button aria-haspopup="dialog" onClick={() => setDirectory(true)}>
          切换恐龙 / 目录与筛选
        </button>
      </div>
      <ul className="exhibit-clade-strip" aria-label="分类目录">
        <li>
          <button
            className={clade === '全部' ? 'active' : ''}
            aria-pressed={clade === '全部'}
            onClick={() => setClade('全部')}
          >
            全部档案<b>{rows.length}</b>
          </button>
        </li>
        {CLADES.map((name) => (
          <li key={name}>
            <button
              className={clade === name ? 'active' : ''}
              aria-pressed={clade === name}
              disabled={!cladeCounts.get(name)}
              onClick={() => setClade(name)}
            >
              {name}
              <b>{cladeCounts.get(name) || 0}</b>
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <div role="alert" className="archive-status archive-error">
          <p>{error}</p>
          <button onClick={() => setRetry((n) => n + 1)}>重新加载</button>
        </div>
      )}
      {current ? (
        <div className="archive-exhibition">
          <div className="archive-display">
            <div className="exhibit-tabs" aria-label="展品展示方式">
              {hasSpeciesPhoto(current.scientific_name) && (
                <button
                  className={view === 'photo' ? 'active' : ''}
                  aria-pressed={view === 'photo'}
                  onClick={() => setView('photo')}
                >
                  标本影像
                </button>
              )}
              <button
                className={
                  view === 'drawing' ||
                  (!hasSpeciesPhoto(current.scientific_name) && view === 'photo')
                    ? 'active'
                    : ''
                }
                aria-pressed={
                  view === 'drawing' ||
                  (!hasSpeciesPhoto(current.scientific_name) && view === 'photo')
                }
                onClick={() => setView('drawing')}
              >
                类群线稿
              </button>
              {current.scientific_name === 'Tyrannosaurus rex' && (
                <button
                  className={view === 'model' ? 'active' : ''}
                  aria-pressed={view === 'model'}
                  onClick={() => setView('model')}
                >
                  3D 骨架展品 · 4.7 MB
                </button>
              )}
            </div>
            {view === 'model' ? (
              <Suspense fallback={<p role="status">正在加载 3D 展品…</p>}>
                <ExhibitViewer />
              </Suspense>
            ) : view === 'drawing' ? (
              <CladeDrawing clade={current.clade} />
            ) : (
              <SpeciesPhoto scientificName={current.scientific_name} clade={current.clade} />
            )}
          </div>
          <article className="archive-detail" aria-live="polite">
            <div className="archive-detail-head">
              <span className={`archive-badge ${current.taxon_rank}`}>
                {RANK_LABEL[current.taxon_rank] || current.taxon_rank}
              </span>
              <h2>{current.common_name || current.scientific_name}</h2>
              <i>{current.scientific_name}</i>
            </div>
            <div className="archive-research-actions">
              <button className="primary" disabled={starting} onClick={() => start(current.id)}>
                {starting ? '正在创建项目…' : '开始研究 ↗'}
              </button>
              {openResearch && <button onClick={openResearch}>手动录入 / 打开项目</button>}
              {current.source?.kind === 'USER_UNVERIFIED' && (
                <span className="evidence-label simulation">用户录入 · 未核验</span>
              )}
            </div>
            <dl className="archive-facts">
              <div>
                <dt>分类</dt>
                <dd>{current.taxonomy || current.clade || '待核'}</dd>
              </div>
              <div>
                <dt>地质时期</dt>
                <dd>{current.evolutionary_period || '待核'}</dd>
              </div>
              <div>
                <dt>分布</dt>
                <dd>{current.region || '待核'}</dd>
              </div>
              <div>
                <dt>证据类型</dt>
                <dd>
                  {current.dna_evidence === 'NO_VERIFIED_DNA'
                    ? '化石与形态 · 无可靠直接 DNA'
                    : current.dna_evidence}
                </dd>
              </div>
            </dl>
            {current.description && <p className="archive-description">{current.description}</p>}

            {(current.research_notes || current.uncertainty) && (
              <details className="archive-evidence">
                <summary>研究证据与争议说明</summary>
                <p>{current.research_notes}</p>
                {current.uncertainty && (
                  <p className="archive-uncertain">存疑：{current.uncertainty}</p>
                )}
              </details>
            )}
            {museum && (
              <a className="archive-source" href={museum.url} target="_blank" rel="noreferrer">
                NHM · {museum.genus} 属级概述 ↗
              </a>
            )}
            <details className="archive-evidence archive-citations">
              <summary>资料出处与引用范围</summary>
              {museum && (
                <p>
                  伦敦自然历史博物馆 · 核验 {museum.verified_at}
                  <br />
                  {museum.scope}
                </p>
              )}
              {current.source && (
                <a
                  className="archive-source"
                  href={current.source.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  资料来源：{current.source.name} ↗
                </a>
              )}
              {current.source?.url.includes('wikipedia.org') && (
                <p className="archive-source-status">
                  数据库条目使用二手资料，正式引用仍需核对原始文献。
                </p>
              )}
            </details>
            <p className="archive-dna-note">
              分子实验使用现代鸟类同源序列，档案不含恐龙 DNA。类群线稿不用于种级鉴定。
            </p>
            <div className="archive-page-controls">
              <button
                disabled={filtered.indexOf(current) === 0}
                onClick={() => setSelected(filtered[filtered.indexOf(current) - 1].id)}
              >
                ← 上一档案
              </button>
              <span>
                {filtered.indexOf(current) + 1} / {filtered.length}
              </span>
              <button
                disabled={filtered.indexOf(current) === filtered.length - 1}
                onClick={() => setSelected(filtered[filtered.indexOf(current) + 1].id)}
              >
                下一档案 →
              </button>
            </div>
          </article>
        </div>
      ) : (
        !busy && !error && <p className="archive-empty">没有匹配的档案，请调整筛选条件。</p>
      )}

      <p className="archive-footnote">
        化石照片可能包含修复、装架或复制部分，说明与授权见图片详情。年代和分布为概述，引用前请核查原始资料。
      </p>
      {directory && (
        <ResearchDrawer title="恐龙目录" onClose={() => setDirectory(false)}>
          <label className="field-block">
            类群
            <select aria-label="筛选类群" value={clade} onChange={(e) => setClade(e.target.value)}>
              <option value="全部">全部档案</option>
              {CLADES.map((name) => (
                <option key={name} value={name}>
                  {name} / {cladeCounts.get(name) || 0}
                </option>
              ))}
            </select>
          </label>
          <p className="archive-rank-note">
            属级 {rankCounts.genus} / 种级 {rankCounts.species} · {filtered.length} 条匹配
          </p>{' '}
          <div className="archive-catalogue">
            <div className="archive-filters">
              <label className="archive-search">
                <span>搜索（中英文名称 / 分类 / 产地）</span>
                <input
                  aria-label="搜索恐龙中英文名称、分类或产地"
                  placeholder="例如：霸王龙 / Tyrannosaurus / 蒙古"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
              <div className="archive-selects">
                <label>
                  时期
                  <select value={period} onChange={(e) => setPeriod(e.target.value)}>
                    <option value="全部">全部</option>
                    {periods.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  分布
                  <select value={region} onChange={(e) => setRegion(e.target.value)}>
                    <option value="全部">全部</option>
                    {regions.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  层级
                  <select value={rank} onChange={(e) => setRank(e.target.value)}>
                    <option value="全部">全部</option>
                    <option value="genus">属级</option>
                    <option value="species">种级</option>
                  </select>
                </label>
                {activeFilters > 0 && (
                  <button className="archive-reset" onClick={reset}>
                    清除筛选
                  </button>
                )}
              </div>
              <span className="archive-match-count">{filtered.length} 条匹配</span>
            </div>
            <ul className="archive-rows" aria-label="恐龙档案列表">
              {filtered.map((item) => (
                <li key={item.id}>
                  <button
                    className={item.id === selected ? 'active' : ''}
                    aria-current={item.id === selected ? 'true' : undefined}
                    onClick={() => {
                      setSelected(item.id);
                      setDirectory(false);
                    }}
                  >
                    <span className="archive-row-name">
                      <strong>{item.common_name || item.scientific_name}</strong>
                      <i>{item.scientific_name}</i>
                    </span>
                    <span className="archive-row-meta">
                      {item.clade || '未分类'} · {item.evolutionary_period || '时期待核'} ·{' '}
                      {item.region || '产地待核'}
                    </span>
                    <span className="archive-row-tags">
                      {hasSpeciesPhoto(item.scientific_name) && (
                        <span className="has-photo-tag">影像</span>
                      )}
                      <span className={`archive-badge ${item.taxon_rank}`}>
                        {RANK_LABEL[item.taxon_rank] || item.taxon_rank}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {!filtered.length && <p>没有匹配的档案，请调整搜索与筛选。</p>}
        </ResearchDrawer>
      )}
    </section>
  );
}
