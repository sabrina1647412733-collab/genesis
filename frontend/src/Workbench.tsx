import {useState} from 'react';
import Results from './Results';
import {api,ProjectPicker} from './ResearchArchive';
import SequenceLibrary from './SequenceLibrary';
import type {Manifest,Result} from './types';
import './results.css';
export type LabState={fasta:string;project:string;confirmed:boolean;manifest:Manifest|null;result:Result|null};

export default function Workbench({mode,state,setState}:{mode:'genome'|'evolution';state:LabState;setState:(value:LabState)=>void}){
 const[busy,setBusy]=useState(''),[error,setError]=useState('');
 const patch=(part:Partial<LabState>)=>setState({...state,...part});
 const change=(text:string)=>{patch({fasta:text,result:null,manifest:null,confirmed:false});setError('')};
 async function sample(){setBusy('读取已核验数据集…');setError('');try{const d=await api('/api/dataset');patch({fasta:d.fasta,manifest:d.manifest,result:null,confirmed:false})}catch(e){setError((e as Error).message)}finally{setBusy('')}}
 async function upload(f:File){setBusy('校验并保存 FASTA…');setError('');try{if(f.size>200000)throw Error('文件不得超过 200 KB');const body=new FormData();body.append('file',f);await api('/api/uploads',{method:'POST',body});change((await f.text()).replace(/^\uFEFF/,''))}catch(e){setError((e as Error).message)}finally{setBusy('')}}
 async function run(evolution:boolean){setBusy(evolution?'MAFFT 比对 → 距离矩阵 → NJ 构树；正在执行真实算法…':'正在计算碱基统计并保存任务…');setError('');patch({result:null});try{const result=await api(evolution?'/api/evolution':'/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fasta:state.fasta,homologous_confirmed:state.confirmed,project_id:state.project||null})});patch({result})}catch(e){setError((e as Error).message)}finally{setBusy('')}}
 const evolution=mode==='evolution';const recordCount=state.fasta.split(/\r?\n/).filter(l=>l.startsWith('>')).length;
 const hasInput=!!state.fasta.trim(),hasResult=!!state.result;

 return <section className="workbench-page">
  <div className="page-heading">
   <div><label>{evolution?'同源序列与系统发育':'序列统计与质量检查'}</label><h1>{evolution?'演化研究工作台':'基因序列实验室'}</h1><p>{evolution?'从同源序列、真实比对到无根基因树。':'导入、检查和分析 DNA，保留每一次实验的来源与参数。'}</p></div>
   <span className="evidence-badge">{evolution?'模型推断':'真实序列计算'}</span>
  </div>

  <ol className="lab-steps" aria-label="实验流程">
   <li className={hasInput?'done':''}><b>01</b>输入序列</li>
   <li className={state.confirmed?'done':''}><b>02</b>确认同源与参数</li>
   <li className={hasResult?'done':''}><b>03</b>运行分析</li>
   <li className={hasResult?'done':''}><b>04</b>查看与导出</li>
  </ol>

  <div className="workbench-grid">
   <div className="workbench-input">
    <fieldset className="workbench-fields" disabled={!!busy}>
     <section className="lab-section">
      <div className="lab-step-head"><span>01</span><h2>序列输入</h2><em>{recordCount} 条待校验序列</em></div>
      <div className="actions">
       <button disabled={!!busy} onClick={sample}>加载鸟类 COX1</button>
       <label className="file-label">导入 FASTA<input aria-label="上传 FASTA" disabled={!!busy} type="file" accept=".fa,.fasta,.fna,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value=''}}/></label>
      </div>
      {state.manifest&&<div className="lab-source-badge">REAL DATA / NCBI RefSeq · {state.manifest.records.length} 条已核验序列</div>}
      {state.manifest&&<p className="input-help">{state.manifest.records.map(s=>s.organism).join(' · ')}<br/>完整 COX1 注释提取；正式论文需检查编码框及比对质量。</p>}
      <textarea aria-label="FASTA 序列" disabled={!!busy} value={state.fasta} onChange={e=>change(e.target.value)} placeholder={'>序列标题\nACGT…'}/>
      <p className="input-help">FASTA · A/C/G/T/N · ≤200 KB · 标题不可重复</p>
      <SequenceLibrary onLoad={change}/>
     </section>

     <section className="lab-section">
      <div className="lab-step-head"><span>02</span><h2>研究项目</h2><em>可选，用于归档</em></div>
      <ProjectPicker value={state.project} onChange={project=>patch({project})}/>
     </section>
    </fieldset>
   </div>

   <aside className="method-sidebar">
    <div className="lab-step-head"><span>03</span><h2>{evolution?'同源与演化推断':'统计与质量检查'}</h2></div>
    <label className="check"><input type="checkbox" disabled={!!busy} checked={state.confirmed} onChange={e=>patch({confirmed:e.target.checked})}/>{evolution?'演化分析确认：同一基因、同方向和可比区段。':'统计确认：序列来自同一基因区段。'}</label>
    <button className="primary" disabled={!!busy||!state.fasta||(evolution&&!state.confirmed)} onClick={()=>run(evolution)}>{evolution?'运行比对与演化分析 →':'运行序列统计 →'}</button>
    <button disabled={!!busy||!state.fasta||(!evolution&&!state.confirmed)} onClick={()=>run(!evolution)}>{evolution?'仅运行序列统计':'运行比对与演化分析'}</button>
    <p className="micro-note">比对算法不能自动证明同源性；单基因树不等于完整物种树，无外群时不推断演化方向。</p>
    <dl className="method-table">
     <div><dt>输入上限</dt><dd>{evolution?'3–16 条 / 50–5,000 bp':'1–32 条 / ≤20,000 bp'}</dd></div>
     <div><dt>{evolution?'比对与建树':'统计口径'}</dt><dd>{evolution?'MAFFT → p-distance → 无根 NJ':'长度、GC%、A/C/G/T/N 计数'}</dd></div>
     <div><dt>存档内容</dt><dd>输入、参数、软件版本与成果文件</dd></div>
    </dl>
   </aside>
  </div>

  {busy&&<div role="status" className="task-status"><span className="status-spinner"/>{busy}<small>结果将写入研究档案，请保持页面打开。</small></div>}
  {error&&<div role="alert" className="error"><strong>此次操作未完成</strong><p>{error}</p><span>检查输入或服务状态后，可直接重试；已保存的历史不会被清空。</span></div>}

  {state.result?<div className="result-area">
   <div className="lab-result-head"><h2>结果与导出</h2><span>{state.result.job_id?'已保存任务 '+state.result.job_id.slice(0,8):'当前会话结果'}</span></div>
   <Results result={state.result}/>
  </div>:!busy&&<div className="empty-state"><span>⌁</span><h2>准备开始实验</h2><p>加载鸟类参考数据，或导入 FASTA 文件。结果会保存在研究档案中。</p></div>}
 </section>;
}
