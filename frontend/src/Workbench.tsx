import {useEffect,useMemo,useRef,useState} from 'react';
import Results from './Results';
import {sequencePreview} from './sequencePreview';
import {api,ProjectPicker} from './ResearchArchive';
import SequenceLibrary from './SequenceLibrary';
import type {Manifest,Result} from './types';
import './results.css';
import {useResearch} from './ResearchContext';
import {labHash,type ResearchMode} from './navigation';
export type LabState={fasta:string;project:string;confirmed:boolean;manifest:Manifest|null;result:Result|null};

export default function Workbench({initialMode='genome',state,setState}:{initialMode?:ResearchMode;state:LabState;setState:(value:LabState)=>void}){
 const[mode,setMode]=useState<ResearchMode>(initialMode);
 useEffect(()=>{setMode(initialMode)},[initialMode]);
 const switchMode=(next:ResearchMode)=>{
  if(next===mode)return;
  setMode(next);
  // 保留输入、清掉上一种分析的结果，避免把统计结果误读成进化结果。
  setState({...state,result:null,confirmed:false});
  history.replaceState(null,'',labHash(next));
 };
 const{project:activeProject}=useResearch();
 const currentProject=useRef(activeProject?.id||'');currentProject.current=activeProject?.id||'';
 const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const[tab,setTab]=useState<'input'|'result'>('input'),[selected,setSelected]=useState(0);
 const preview=useMemo(()=>sequencePreview(state.fasta),[state.fasta]);
 useEffect(()=>{if(state.result)setTab('result')},[state.result]);
 const[busy,setBusy]=useState(''),[error,setError]=useState('');
 const patch=(part:Partial<LabState>)=>setState({...state,...part});
 const change=(text:string)=>{patch({fasta:text,result:null,manifest:null,confirmed:false});setError('')};
 async function sample(){setBusy('读取已核验数据集…');setError('');try{const d=await api('/api/dataset');patch({fasta:d.fasta,manifest:d.manifest,result:null,confirmed:false})}catch(e){setError((e as Error).message)}finally{setBusy('')}}
 async function upload(f:File){setBusy('校验并保存 FASTA…');setError('');try{if(f.size>200000)throw Error('文件不得超过 200 KB');const body=new FormData();body.append('file',f);await api('/api/uploads',{method:'POST',body});change((await f.text()).replace(/^\uFEFF/,''))}catch(e){setError((e as Error).message)}finally{setBusy('')}}
 async function run(evolution:boolean){const submittedProject=currentProject.current;setBusy(evolution?'MAFFT 比对 → 距离矩阵 → NJ 构树；正在执行真实算法…':'正在计算碱基统计并保存任务…');setError('');patch({result:null});try{const result=await api(evolution?'/api/evolution':'/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fasta:state.fasta,homologous_confirmed:state.confirmed,project_id:submittedProject||null})});if(mounted.current&&currentProject.current===submittedProject)patch({result});else if(mounted.current)setError('实验已保存在原研究项目，请到研究成果打开。')}catch(e){setError((e as Error).message)}finally{setBusy('')}}
 const evolution=mode==='evolution';const recordCount=state.fasta.split(/\r?\n/).filter(l=>l.startsWith('>')).length;
 const hasInput=!!state.fasta.trim(),hasResult=!!state.result;

 const current=preview.records[selected]||preview.records[0];
 const total=preview.records.reduce((n,r)=>n+r.length,0);
 return <section className={`studio-page sequence-studio${tab==='result'&&hasResult?' reading-result':''}`}>
  <div className="research-heading"><div><h1>{evolution?'演化研究':'DNA 序列分析'}</h1><p>{evolution?'选择可比的同源序列，完成真实比对与无根基因树推断。':'加载参考数据或导入 FASTA，检查后运行并保存。'}</p></div><span className="evidence-label">{evolution?'模型推断 · 无 bootstrap':'实际序列计算'}</span></div>
  <div className="studio-viewbar"><div className="workspace-switch"><button className={tab==='input'?'active':''} aria-pressed={tab==='input'} onClick={()=>setTab('input')}>输入序列</button><button disabled={!hasResult} className={tab==='result'?'active':''} aria-pressed={tab==='result'} onClick={()=>setTab('result')}>查看结果</button></div><div className="analysis-switch" role="group" aria-label="分析类型"><button className={evolution?'':'active'} aria-pressed={!evolution} onClick={()=>switchMode('genome')}>统计与质量检查</button><button className={evolution?'active':''} aria-pressed={evolution} onClick={()=>switchMode('evolution')}>比对与演化</button></div></div>
  {tab==='input'?<fieldset className="sequence-workbench" disabled={!!busy}>
   <div className="sequence-sourcebar"><div className="input-actions"><button onClick={sample}>加载鸟类 COX1 ↗</button><label className="file-label">导入 FASTA<input aria-label="上传 FASTA" type="file" accept=".fa,.fasta,.fna,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value=''}}/></label></div><span>{preview.records.length} 条序列 / {total.toLocaleString()} bp</span></div>
   <p className="source-caption">{state.manifest?`真实参考数据 · NCBI RefSeq · ${state.manifest.records.length} 条现代鸟类 COX1`:'用户输入 · 序列来源尚未核验'}</p>
   <label className="editor-label" htmlFor="fasta-editor">FASTA 序列<span>{recordCount} 条标题</span></label>
   <textarea id="fasta-editor" aria-label="FASTA 序列" value={state.fasta} onChange={e=>change(e.target.value)} placeholder={'>序列标题\nACGT…'} spellCheck={false}/>
   <div className="sequence-editor-foot"><p>A/C/G/T/N · ≤200 KB · 标题不可重复</p><span>输入预览，提交后由服务器严格校验</span></div>
   {preview.issues.length>0&&<div role="alert" className="input-issues">{preview.issues.map(t=><p key={t}>{t}</p>)}</div>}
   {current&&<div className="sequence-preview-line"><label>预览序列<select aria-label="预览输入序列" value={preview.records.indexOf(current)} onChange={e=>setSelected(Number(e.target.value))}>{preview.records.map((r,i)=><option key={i} value={i}>{r.id}</option>)}</select></label><span>{current.length} bp · GC {current.gc===null?'不适用':current.gc.toFixed(2)+'%'} · N {current.unknown}</span><div className="base-ribbon" aria-label="选中序列前 180 个碱基">{[...current.sequence.slice(0,180)].map((b,i)=><i key={i} data-base={b} title={`位点 ${i+1}: ${b}`}/>)}</div><small>显示前 {Math.min(180,current.length)} bp</small></div>}
   <div className="studio-runbar"><label className="check"><input type="checkbox" checked={state.confirmed} onChange={e=>patch({confirmed:e.target.checked})}/>{evolution?'确认序列来自同一基因、同方向及可比区段。':'已检查输入与来源；统计支持单条或多条 DNA。'}</label><button className="primary" disabled={!!busy||!hasInput||preview.issues.length>0||(evolution&&!state.confirmed)} onClick={()=>run(evolution)}>{busy?'正在计算…':evolution?'运行比对与演化分析':'运行序列统计'}</button></div>
   <div className="studio-support"><details><summary>方法、输入限制与科学边界</summary><dl className="method-table"><div><dt>输入上限</dt><dd>{evolution?'3–16 条 / 每条 50–5,000 bp':'1–32 条 / 每条 ≤20,000 bp'}</dd></div><div><dt>方法</dt><dd>{evolution?'MAFFT → p-distance → 无根 NJ':'长度、GC%、A/C/G/T/N 计数'}</dd></div><div><dt>归档</dt><dd>输入、参数、软件版本及结果文件</dd></div></dl><p>{evolution?'算法不能自动证明同源性。单基因树不等于完整物种树；无外群时不推断演化方向，未做 bootstrap。':'GC 分母只计 A/C/G/T，N 单独统计；碱基组成不能证明来源或测序质量。'}</p></details><details><summary>已保存序列与归档项目</summary><ProjectPicker value={activeProject?.id||''} onChange={project=>patch({project})}/><SequenceLibrary onLoad={change}/></details></div>
  </fieldset>:state.result&&<div className="scientific-stage research-primary"><Results result={state.result}/></div>}
  {busy&&<p role="status" className="task-status">{busy}</p>}{error&&<div role="alert" className="error"><strong>此次操作未完成</strong><p>{error}</p></div>}
 </section>;
}
