import {useEffect,useMemo,useState} from 'react';
import SpeciesPhoto from './SpeciesPhoto';
import './archive.css';

type Species={
 id:string;scientific_name:string;common_name:string;taxonomy:string;evolutionary_period:string|null;region:string|null;
 dna_evidence:string;research_notes:string;description:string;taxon_rank:string;clade:string|null;image_status:string;uncertainty:string;
 source:{name:string;url:string}|null;
};
const CLADES=['兽脚类','蜥脚形类','鸟脚类','角龙类','剑龙类','甲龙类','肿头龙类'];
const PERIOD_ORDER=['三叠纪晚期','侏罗纪早期','侏罗纪中期','侏罗纪晚期','白垩纪早期','白垩纪晚期'];
const RANK_LABEL:Record<string,string>={genus:'属级',species:'种级'};

export default function Archive(){
 const[q,setQ]=useState('');
 const[clade,setClade]=useState('全部');
 const[period,setPeriod]=useState('全部');
 const[region,setRegion]=useState('全部');
 const[rank,setRank]=useState('全部');
 const[selected,setSelected]=useState<string|null>(null);
 const[rows,setRows]=useState<Species[]>([]);
 const[error,setError]=useState('');
 const[busy,setBusy]=useState(true);
 const[retry,setRetry]=useState(0);

 useEffect(()=>{
  const abort=new AbortController();setBusy(true);setError('');
  fetch('/api/species?non_avian=true&limit=200',{signal:abort.signal})
   .then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.detail||'物种数据库不可用');setRows(d)})
   .catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:'档案暂时不可用')})
   .finally(()=>{if(!abort.signal.aborted)setBusy(false)});
  return()=>abort.abort();
 },[retry]);

 const regions=useMemo(()=>{
  const counts=new Map<string,number>();
  rows.forEach(r=>{if(r.region)counts.set(r.region,(counts.get(r.region)||0)+1)});
  return [...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'zh')).map(([name])=>name);
 },[rows]);
 const periods=useMemo(()=>{
  const present=new Set(rows.map(r=>r.evolutionary_period).filter(Boolean) as string[]);
  return PERIOD_ORDER.filter(p=>present.has(p));
 },[rows]);
 const cladeCounts=useMemo(()=>{
  const counts=new Map<string,number>();
  rows.forEach(r=>{if(r.clade)counts.set(r.clade,(counts.get(r.clade)||0)+1)});
  return counts;
 },[rows]);
 const rankCounts=useMemo(()=>{
  const counts={genus:0,species:0};
  rows.forEach(r=>{if(r.taxon_rank==='genus')counts.genus+=1;else counts.species+=1});
  return counts;
 },[rows]);

 const filtered=useMemo(()=>{
  const needle=q.trim().toLowerCase();
  return rows.filter(r=>{
   if(clade!=='全部'&&r.clade!==clade)return false;
   if(period!=='全部'&&r.evolutionary_period!==period)return false;
   if(region!=='全部'&&r.region!==region)return false;
   if(rank!=='全部'&&r.taxon_rank!==rank)return false;
   if(!needle)return true;
   return [r.scientific_name,r.common_name,r.taxonomy,r.region,r.description].join(' ').toLowerCase().includes(needle);
  });
 },[rows,q,clade,period,region,rank]);

 useEffect(()=>{
  if(!filtered.length){setSelected(null);return}
  if(!filtered.some(r=>r.id===selected))setSelected(filtered[0].id);
 },[filtered,selected]);

 const current=filtered.find(r=>r.id===selected)||null;
 const activeFilters=[clade,period,region,rank].filter(v=>v!=='全部').length+(q.trim()?1:0);
 const reset=()=>{setQ('');setClade('全部');setPeriod('全部');setRegion('全部');setRank('全部')};

 return <section className="archive-page">
  <header className="archive-head">
   <div>
    <span className="archive-eyebrow">化石与形态证据</span>
    <h1>恐龙档案馆</h1>
    <p>按分类、地质时期与化石产地检索 100 条恐龙档案；属级介绍与种级档案分开标注，没有经过核验的配图会明确写出。</p>
   </div>
   <p className="archive-total"><strong>{filtered.length}</strong><span>条匹配 / 共 {rows.length} 条</span></p>
  </header>

  {busy&&<p role="status" className="archive-status">正在读取物种档案…</p>}
  {error&&<div role="alert" className="archive-status archive-error"><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>重新加载</button></div>}

  <div className="archive-shell">
   <aside className="archive-clades" aria-label="分类目录">
    <h2>分类目录</h2>
    <ul>
     <li><button className={clade==='全部'?'active':''} aria-pressed={clade==='全部'} onClick={()=>setClade('全部')}>全部<b>{rows.length}</b></button></li>
     {CLADES.map(name=><li key={name}><button className={clade===name?'active':''} aria-pressed={clade===name} disabled={!cladeCounts.get(name)} onClick={()=>setClade(name)}>{name}<b>{cladeCounts.get(name)||0}</b></button></li>)}
    </ul>
    <p className="archive-rank-note">属级 {rankCounts.genus} · 种级 {rankCounts.species}</p>
   </aside>

   <div className="archive-catalogue">
    <div className="archive-filters">
     <input aria-label="搜索恐龙中英文名称、分类或产地" placeholder="搜索中英文名称 / 分类 / 产地" value={q} onChange={e=>setQ(e.target.value)}/>
     <div className="archive-selects">
      <label>时期<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="全部">全部</option>{periods.map(p=><option key={p} value={p}>{p}</option>)}</select></label>
      <label>分布<select value={region} onChange={e=>setRegion(e.target.value)}><option value="全部">全部</option>{regions.map(p=><option key={p} value={p}>{p}</option>)}</select></label>
      <label>层级<select value={rank} onChange={e=>setRank(e.target.value)}><option value="全部">全部</option><option value="genus">属级</option><option value="species">种级</option></select></label>
      {activeFilters>0&&<button className="archive-reset" onClick={reset}>清除筛选（{activeFilters}）</button>}
     </div>
    </div>
    {!busy&&!error&&!filtered.length&&<p className="archive-empty">没有匹配的档案，试试其他名称、分类或时期。</p>}
    <ul className="archive-rows" aria-label="恐龙档案列表">
     {filtered.map(item=><li key={item.id}>
      <button className={item.id===selected?'active':''} aria-current={item.id===selected?'true':undefined} onClick={()=>setSelected(item.id)}>
       <span className="archive-row-name"><strong>{item.common_name||item.scientific_name}</strong><i>{item.scientific_name}</i></span>
       <span className="archive-row-meta">{item.clade||'未分类'} · {item.evolutionary_period||'时期待核'} · {item.region||'产地待核'}</span>
       <span className={`archive-badge ${item.taxon_rank}`}>{RANK_LABEL[item.taxon_rank]||item.taxon_rank}</span>
      </button>
     </li>)}
    </ul>
   </div>

   <aside className="archive-detail" aria-live="polite">
    {current?<>
     <div className="archive-detail-media">
      <SpeciesPhoto scientificName={current.scientific_name}/>
     </div>
     <div className="archive-detail-head">
      <span className={`archive-badge ${current.taxon_rank}`}>{RANK_LABEL[current.taxon_rank]||current.taxon_rank}</span>
      <h2>{current.common_name||current.scientific_name}</h2>
      <i>{current.scientific_name}</i>
     </div>
     <dl className="archive-facts">
      <div><dt>分类</dt><dd>{current.taxonomy||current.clade||'待核'}</dd></div>
      <div><dt>地质时期</dt><dd>{current.evolutionary_period||'待核'}</dd></div>
      <div><dt>分布</dt><dd>{current.region||'待核'}</dd></div>
      <div><dt>证据类型</dt><dd>{current.dna_evidence==='NO_VERIFIED_DNA'?'骨骼与形态证据（无可靠直接 DNA）':current.dna_evidence}</dd></div>
     </dl>
     {current.description&&<p className="archive-description">{current.description}</p>}
     {current.research_notes&&<div className="archive-evidence"><h3>研究证据</h3><p>{current.research_notes}</p></div>}
     {current.uncertainty&&<p className="archive-uncertain">存疑：{current.uncertainty}</p>}
     <p className="archive-dna-note">本档案不包含恐龙 DNA 序列；分子演化实验使用现代鸟类同源 COX1 序列。</p>
     {current.source&&<a className="archive-source" href={current.source.url} target="_blank" rel="noreferrer">资料来源：{current.source.name} ↗</a>}
    </>:<p className="archive-empty">选择左侧档案查看详情。</p>}
   </aside>
  </div>

  <p className="archive-footnote">年代、分布与体长为物种概述，不能替代标本测年或种级鉴定；标注「待核」的字段仍需查证原始文献。照片含装架骨骼、修复或复制展品，具体说明与授权见图片详情。</p>
 </section>;
}
