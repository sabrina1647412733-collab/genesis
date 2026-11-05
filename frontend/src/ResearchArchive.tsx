import {useEffect,useState} from 'react';
import Results from './Results';
import type {Result} from './types';
export type Project={id:string;title:string};
export type Job={id:string;algorithm:string;status:string;created_at:string;error:string|null;project_id:string|null};
export async function api(url:string,options?:RequestInit){const r=await fetch(url,options);let d;try{d=await r.json()}catch{throw Error('服务返回无效响应，请检查数据库连接')}if(!r.ok)throw Error(typeof d.detail==='string'?d.detail:d.detail?.message||'请求失败');return d}
export function ProjectPicker({value,onChange}:{value:string;onChange:(id:string)=>void}){
 const[projects,setProjects]=useState<Project[]>([]),[title,setTitle]=useState(''),[error,setError]=useState('');
 const load=()=>api('/api/projects').then(setProjects).catch(e=>setError(e.message));useEffect(()=>{load()},[]);
 async function create(){try{const p=await api('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,description:'GENESIS 研究项目'})});setTitle('');await load();onChange(p.id);setError('')}catch(e){setError((e as Error).message)}}
 return <div className="project-picker"><label>关联研究项目 <select aria-label="研究项目" value={value} onChange={e=>onChange(e.target.value)}><option value="">未分组</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label><input aria-label="新研究项目名称" value={title} onChange={e=>setTitle(e.target.value)} placeholder="新研究项目名称" maxLength={200}/><button disabled={!title.trim()} onClick={create}>创建项目</button>{error&&<p className="amber">{error}</p>}</div>
}
export function SavedFiles({jobId}:{jobId:string}){
 const[files,setFiles]=useState<{id:string;filename:string;kind:string;byte_size:number}[]>([]),[error,setError]=useState(''),[packing,setPacking]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{api('/api/artifacts?job_id='+jobId).then(setFiles).catch(e=>setError(e.message))},[jobId,revision]);
 async function pack(){setPacking(true);setError('');try{await api(`/api/jobs/${jobId}/bundle`,{method:'POST'});setRevision(n=>n+1)}catch(e){setError((e as Error).message)}finally{setPacking(false)}}
 async function upload(f:File){try{const body=new FormData();body.append('file',f);await api(`/api/jobs/${jobId}/artifacts`,{method:'POST',body});setRevision(n=>n+1);setError('')}catch(e){setError((e as Error).message)}}
 return <div className="panel"><label>PERSISTED RESEARCH ARTIFACTS</label><div className="panel-title"><h2>实验成果文件</h2><button disabled={packing} onClick={pack}>{packing?'正在校验并打包…':'生成完整实验归档 ZIP'}</button></div><p className="input-help">含原始 FASTA、结果、图表及哈希清单；生成后保留在此任务档案。</p><div className="actions">{files.map(f=><a className="artifact-link" key={f.id} href={`/api/artifacts/${f.id}/download`}>{f.filename} ↓ <small>{f.byte_size.toLocaleString()} B</small></a>)}</div><label>附加图表或报告（PNG / CSV / JSON / Markdown，≤5 MB）<input aria-label="保存研究成果文件" type="file" accept=".png,.csv,.json,.md" onChange={e=>{const f=e.target.files?.[0];if(f){if(f.size>5000000)setError('文件不能超过 5 MB');else void upload(f)}e.target.value=''}}/></label>{error&&<p role="alert" className="amber">{error}</p>}</div>
}
const ALGORITHM_LABEL:Record<string,string>={statistics:'序列统计',evolution:'比对与演化',reconstruction:'模拟重建'};
const STATUS_LABEL:Record<string,string>={pending:'等待运行',running:'运行中',completed:'已完成',failed:'失败',interrupted:'已中断'};
export default function ResearchArchive(){
 const[jobs,setJobs]=useState<Job[]>([]),[project,setProject]=useState(''),[algorithm,setAlgorithm]=useState(''),[status,setStatus]=useState(''),[q,setQ]=useState('');
 const[result,setResult]=useState<Result|null>(null),[openedFrom,setOpenedFrom]=useState<string>(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{const abort=new AbortController();setBusy(true);setError('');const params=new URLSearchParams();if(project)params.set('project_id',project);if(algorithm)params.set('algorithm',algorithm);api('/api/jobs?'+params,{signal:abort.signal}).then(d=>{if(!abort.signal.aborted)setJobs(d)}).catch(e=>{if(!abort.signal.aborted)setError(e.message)}).finally(()=>{if(!abort.signal.aborted)setBusy(false)});return()=>abort.abort()},[project,algorithm,revision]);
 useEffect(()=>{setResult(null);setOpenedFrom('')},[project,algorithm,status]);
 const filtered=jobs.filter(job=>{
  if(status&&job.status!==status)return false;
  if(!q.trim())return true;
  const needle=q.trim().toLowerCase();
  return [job.id,job.algorithm,ALGORITHM_LABEL[job.algorithm]||'',new Date(job.created_at).toLocaleDateString('zh-CN')].join(' ').toLowerCase().includes(needle);
 });
 async function open(job:Job){try{setBusy(true);setError('');const d=await api('/api/jobs/'+job.id);if(!d.result)throw Error(d.error||'任务尚无结果');setResult(d.result);setOpenedFrom(job.id)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function run(job:Job){try{setBusy(true);setError('');setResult(await api(`/api/jobs/${job.id}/run`,{method:'POST'}));setOpenedFrom(job.id);setRevision(n=>n+1)}catch(e){setError((e as Error).message);setRevision(n=>n+1)}finally{setBusy(false)}}
 return <section className="workbench-page">
  <div className="page-heading">
   <div><label>RESEARCH ARCHIVE / EXPERIMENT HISTORY</label><h1>研究成果</h1><p>重新打开以前的实验，查看方法、树与已保存的成果文件；所有任务都保存在数据库中，重启后仍可查询。</p></div>
   <span className="evidence-badge">数据库持久化</span>
  </div>

  <div className="archive-toolbar">
   <ProjectPicker value={project} onChange={setProject}/>
   <div className="archive-selects">
    <label>算法<select aria-label="筛选任务类型" value={algorithm} onChange={e=>setAlgorithm(e.target.value)}><option value="">全部</option><option value="statistics">序列统计</option><option value="evolution">比对与演化</option><option value="reconstruction">模拟重建</option></select></label>
    <label>状态<select aria-label="筛选任务状态" value={status} onChange={e=>setStatus(e.target.value)}><option value="">全部</option><option value="completed">已完成</option><option value="pending">等待运行</option><option value="failed">失败</option></select></label>
    <input aria-label="搜索任务" placeholder="搜索任务编号 / 日期" value={q} onChange={e=>setQ(e.target.value)}/>
    <button onClick={()=>setRevision(n=>n+1)}>刷新档案</button>
    <span className="archive-count">{filtered.length} / {jobs.length} 个任务</span>
   </div>
  </div>

  {busy&&<p role="status" className="archive-status">读取/运行数据库任务…</p>}
  {error&&<p role="alert" className="amber">{error}</p>}

  <div className="scroll archive-table"><table><thead><tr><th>任务</th><th>算法</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead><tbody>
   {filtered.map(j=><tr key={j.id} className={j.id===openedFrom?'opened':''}>
    <td><code>{j.id.slice(0,8)}</code></td>
    <td>{ALGORITHM_LABEL[j.algorithm]||j.algorithm}</td>
    <td><span className={`status-pill ${j.status}`}>{STATUS_LABEL[j.status]||j.status}</span>{j.error&&<p className="amber">{j.error}</p>}</td>
    <td>{new Date(j.created_at).toLocaleString('zh-CN')}</td>
    <td>{j.status==='completed'?<button disabled={busy} onClick={()=>open(j)}>打开结果 / 树</button>:j.status==='pending'?<button disabled={busy} onClick={()=>run(j)}>运行已保存任务</button>:<span className="muted">保留输入与错误记录</span>}</td>
   </tr>)}
  </tbody></table></div>
  {!busy&&!error&&!filtered.length&&<p className="archive-empty">没有匹配的任务；清空筛选或先在实验室运行一次分析。</p>}

  {result&&<div className="result-area">
   <div className="lab-result-head"><h2>已打开的实验结果</h2><span>任务 {openedFrom.slice(0,8)} · 方法、参数与成果文件可追溯</span></div>
   <Results result={result}/>
  </div>}
 </section>;
}
