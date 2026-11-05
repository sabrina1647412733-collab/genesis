import {useState} from 'react';
import {GeneTree,GcChart,DistanceChart,ConsensusChart} from './ScientificCharts';
import ReportTools from './ReportTools';
import {SavedFiles} from './ResearchArchive';
import type {Result} from './types';
import './results.css';

export function download(text:string,name:string,type='text/plain'){
 const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const metricNames:Record<string,string>={fragment_count:'模拟片段数',reference_length:'参考长度 / bp',covered_sites:'有效观测位点',coverage_fraction:'有效观测覆盖率',callable_sites:'共识 A/C/G/T 位点',evaluated_sites:'可评估真值位点',reference_unknown_sites:'参考 N 位点',read_covered_sites:'片段覆盖位点',read_coverage_fraction:'片段覆盖率',accuracy_on_called_sites:'可评估位点准确率',correct_fraction_all_sites:'全部参考位点正确占比',damage_events:'模拟损伤事件',error_events:'模拟替换事件'};
const cell=(value:unknown)=>{let s=String(value);if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
type View='tree'|'compare'|'method';

const shortVersion=(text:string|undefined)=>{if(!text)return '—';const match=String(text).match(/v?\d+\.\d+(?:\.\d+)?/);return match?match[0]:String(text).split('\n')[0].slice(0,40)};

export default function Results({result}:{result:Result}){
 const[revision,setRevision]=useState(0);
 const[view,setView]=useState<View>('tree');
 const e=result.evolution;
 const csv='\uFEFF'+['sequence,length,gc_percent,A,C,G,T,N',...result.records.map(r=>[cell(r.id),r.length,r.gc_percent??'',...['A','C','G','T','N'].map(b=>r.counts[b])].join(','))].join('\n');
 const save=()=>setRevision(n=>n+1);

 const recordsTable=<div className="scroll"><table><thead><tr><th>序列 / SOURCE</th><th>长度 bp</th><th>GC %</th><th>A / C / G / T</th><th>N</th></tr></thead><tbody>{result.records.map(r=><tr key={r.id}><td>{r.id}</td><td>{r.length}</td><td>{r.gc_percent?.toFixed(2)??'不适用'}</td><td>{['A','C','G','T'].map(b=>r.counts[b]).join(' / ')}</td><td>{r.counts.N}</td></tr>)}</tbody></table></div>;
 const gcBlock=<><GcChart result={result} onSaved={save}/><p className="result-note">GC 分母为 A+C+G+T，N 单独计数。输入哈希：<code>{result.sha256}</code></p></>;
 const sourcesBlock=result.sources&&<section className="result-section"><h3>数据来源 / NCBI RefSeq</h3>{result.sources.records.map(s=><p key={s.id}><a href={s.source} target="_blank" rel="noreferrer">{s.accession} ↗</a> · {s.organism} · {s.gene} · {s.length} bp</p>)}<p className="result-note">依据数据库注释提取；原始 GenBank 记录及提取位置保存在项目 data 目录和实验来源清单。</p></section>;
 const warnings=result.warnings?.map(w=><p className="amber" key={w}>{w}</p>);

 const treeView=<>
  <div className="metrics"><div>比对长度<strong>{e!.alignment_length} bp</strong></div><div>共同有效位点<strong>{e!.valid_sites}</strong></div><div>保守 / 变异<strong>{e!.conserved_sites} / {e!.variable_sites}</strong></div><div>排除位点<strong>{e!.excluded_sites}</strong></div></div>
  <GeneTree result={result} onSaved={save}/>
 </>;

 const compareView=<>
  <DistanceChart result={result} onSaved={save}/>
  <section className="result-section"><h3>遗传距离 / p-distance</h3><p className="result-note">全局完整删除：含 N 或缺口的列从所有序列共同排除，所有距离使用同一组位点。</p>
   <div className="scroll"><table className="matrix"><thead><tr><th>序列</th>{e!.names.map((_,i)=><th key={i}>{i+1}</th>)}</tr></thead><tbody>{e!.matrix.map((row,i)=><tr key={i}><th>{i+1} / {e!.names[i]}</th>{row.map((v,j)=><td key={j} style={{background:`rgba(133,198,179,${v*.9+.03})`}}>{v.toFixed(4)}</td>)}</tr>)}</tbody></table></div>
  </section>
  <section className="result-section"><h3>比对位点浏览器</h3><p className="result-note">青绿为共同保守位点；琥珀为变异或含缺失的列。横向滚动查看全部位点。</p>
   <div className="alignment">{e!.aligned_sequences.map((s,i)=><div key={i}><b>{i+1}</b>{[...s].map((b,k)=><span className={e!.aligned_sequences.every(t=>t[k]===s[k])&&'ACGT'.includes(b)?'conserved':'variable'} key={k} title={`序列 ${i+1} / 位点 ${k+1}`}>{b}</span>)}</div>)}</div>
  </section>
 </>;

 const methodView=<>
  {e&&<section className="result-section"><h3>方法与参数</h3>
   <dl className="method-table">
    <div><dt>多序列比对</dt><dd title={e.mafft_version}>MAFFT {shortVersion(e.mafft_version)}</dd></div>
    <div><dt>距离模型</dt><dd>{e.model}</dd></div>
    <div><dt>缺失处理</dt><dd>{e.missing_policy}</dd></div>
    <div><dt>建树方法</dt><dd>{e.tree_method}</dd></div>
    <div><dt>比对长度 / 有效位点</dt><dd>{e.alignment_length} bp / {e.valid_sites}</dd></div>
    <div><dt>保守 / 变异 / 排除</dt><dd>{e.conserved_sites} / {e.variable_sites} / {e.excluded_sites}</dd></div>
   </dl>
   <p className="result-note">MAFFT 比对 → p-distance → 无根邻接法（NJ），未做替换饱和校正与 bootstrap 支持度评估。单基因树不等于完整物种树；无外群时不推断演化方向。</p>
  </section>}
  <section className="result-section"><h3>序列统计</h3>{recordsTable}</section>
  {e&&<section className="result-section"><h3>碱基组成</h3>{gcBlock}</section>}
  {sourcesBlock}
  {warnings}
 </>;

 const statsView=<>{recordsTable}{gcBlock}{sourcesBlock}{warnings}</>;

 return <div className="result-view">
  <ReportTools result={result} onSaved={save}/>
  {result.job_id&&<SavedFiles key={`${result.job_id}-${revision}`} jobId={result.job_id}/>}
  {result.simulation&&<>
   <ConsensusChart result={result} onSaved={save}/>
   <section className="result-section"><label>SIMULATION / 已保存的模拟实验</label><h2>{result.simulation.algorithm}</h2><p className="amber">{result.simulation.limitations}</p>
    <div className="metrics">{Object.entries(result.simulation.metrics).map(([k,v])=><div key={k}>{metricNames[k]||k}<strong>{v===null?'不适用':k.includes('fraction')||k==='accuracy_on_called_sites'?(v*100).toFixed(2)+'%':Number.isInteger(v)?v:Number(v).toFixed(4)}</strong></div>)}</div>
   </section>
  </>}

  <header className="result-head">
   <div><label>{result.classification}</label><h2>实验记录 / {result.created_at.slice(0,19).replace('T',' ')} UTC</h2></div>
   <button onClick={()=>download(JSON.stringify(result,null,2),'genesis-experiment.json','application/json')}>完整实验 JSON ↓</button>
  </header>
  <div className="actions result-actions">
   <button onClick={()=>download(csv,'genesis-statistics.csv','text/csv')}>统计 CSV ↓</button>
   {e&&<><button onClick={()=>download(e.newick,'genesis-tree.nwk')}>Newick ↓</button><button onClick={()=>download(e.aligned_fasta,'genesis-alignment.fasta')}>比对 FASTA ↓</button><button onClick={()=>download('\uFEFF'+[['',...e.names].map(cell).join(','),...e.matrix.map((row,i)=>[cell(e.names[i]),...row].join(','))].join('\n'),'genesis-distance.csv','text/csv')}>距离 CSV ↓</button></>}
  </div>

  {e?<>
   <div className="result-tabs" role="tablist" aria-label="演化结果视图">
    <button role="tab" aria-selected={view==='tree'} className={view==='tree'?'active':''} onClick={()=>setView('tree')}>系统发育树</button>
    <button role="tab" aria-selected={view==='compare'} className={view==='compare'?'active':''} onClick={()=>setView('compare')}>比对与距离</button>
    <button role="tab" aria-selected={view==='method'} className={view==='method'?'active':''} onClick={()=>setView('method')}>方法与来源</button>
   </div>
   <div role="tabpanel">{view==='tree'?treeView:view==='compare'?compareView:methodView}</div>
  </>:statsView}
 </div>;
}
