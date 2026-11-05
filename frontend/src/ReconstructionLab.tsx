import {useEffect,useState} from 'react';
import Results from './Results';
import {api,ProjectPicker} from './ResearchArchive';
import type {Result} from './types';
import './results.css';

const PARAMS=[
 {key:'seed',title:'随机种子',min:0,max:2147483647,step:1,hint:'同一种子可复现同一次模拟'},
 {key:'coverage',title:'目标覆盖度 ×',min:1,max:100,step:1,hint:'参考序列被片段覆盖的平均倍数'},
 {key:'fragment',title:'片段长度 bp',min:10,max:500,step:1,hint:'每条模拟片段的长度'},
 {key:'damage',title:'端部损伤率',min:0,max:1,step:.01,hint:'片段末端 C→T / G→A 的概率'},
 {key:'errorRate',title:'替换错误率',min:0,max:.25,step:.01,hint:'模拟测序错误引入的随机替换'},
] as const;

export default function ReconstructionLab(){
 const[sequences,setSequences]=useState<{id:string;label:string}[]>([]);
 const[reference,setReference]=useState('');
 const[project,setProject]=useState('');
 const[values,setValues]=useState<Record<string,number>>({seed:42,coverage:10,damage:.1,errorRate:.01,fragment:60});
 const[result,setResult]=useState<Result|null>(null);
 const[busy,setBusy]=useState(false);
 const[error,setError]=useState('');

 useEffect(()=>{api('/api/sequences').then(d=>{setSequences(d);if(d.length)setReference(d[0].id)}).catch(e=>setError(e.message))},[]);
 const set=(key:string,value:number)=>setValues(v=>({...v,[key]:value}));

 async function run(){
  try{setBusy(true);setError('');
   setResult(await api('/api/reconstructions',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({reference_sequence_id:reference,project_id:project||null,seed:values.seed,coverage:values.coverage,damage_rate:values.damage,error_rate:values.errorRate,fragment_length:values.fragment})}));
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const selected=sequences.find(s=>s.id===reference);

 return <section className="workbench-page">
  <div className="page-heading">
   <div><label>RECONSTRUCTION LAB / SIMULATION</label><h1>虚拟损伤与共识重建</h1>
    <p>随机片段化、端部损伤、随机替换与多数共识：用已知参考序列生成可复现的教学模拟，用来理解古 DNA 研究中的方法边界。</p></div>
   <span className="evidence-badge">教学模拟 · 非真实古 DNA</span>
  </div>

  <div className="alert amber-alert"><strong>不能被当作真实古 DNA 重建</strong><p>片段位置使用模拟真值进行投票，不执行未知位置读段映射，也不涉及任何恐龙 DNA。所有结果都标记为 SIMULATION。</p></div>

  <ol className="lab-steps" aria-label="模拟流程"><li className={reference?'done':''}><b>01</b>选择参考序列</li><li><b>02</b>设置损伤参数</li><li className={result?'done':''}><b>03</b>运行并保存</li><li className={result?'done':''}><b>04</b>查看对比与导出</li></ol>

  <div className="workbench-grid">
   <div className="workbench-input">
    <section className="lab-section">
     <div className="lab-step-head"><span>01</span><h2>参考序列</h2><em>来自已核验的鸟类 COX1 数据集</em></div>
     <label className="field-block">模拟用参考序列
      <select aria-label="模拟参考序列" value={reference} onChange={e=>setReference(e.target.value)}>
       {sequences.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
     </label>
     {selected&&<p className="input-help">当前参考：{selected.label} · 片段将按设定覆盖度随机采样并做端部损伤。</p>}
    </section>

    <section className="lab-section">
     <div className="lab-step-head"><span>02</span><h2>模拟参数</h2><em>参数会写入实验档案</em></div>
     <div className="param-grid">
      {PARAMS.map(p=><label key={p.key} className="param">
       <span>{p.title}</span>
       <input aria-label={p.title} type="number" min={p.min} max={p.max} step={p.step} value={values[p.key]} onChange={e=>set(p.key,Number(e.target.value))}/>
       <small>{p.hint}</small>
      </label>)}
     </div>
    </section>

    <section className="lab-section">
     <div className="lab-step-head"><span>—</span><h2>归档</h2><em>可选</em></div>
     <ProjectPicker value={project} onChange={setProject}/>
    </section>
   </div>

   <aside className="method-sidebar">
    <div className="lab-step-head"><span>03</span><h2>运行模拟</h2></div>
    <dl className="method-table">
     <div><dt>参考</dt><dd>{selected?selected.label:'未选择'}</dd></div>
     <div><dt>覆盖度 / 片段</dt><dd>{values.coverage}× / {values.fragment} bp</dd></div>
     <div><dt>损伤 / 错误</dt><dd>{(values.damage*100).toFixed(0)}% / {(values.errorRate*100).toFixed(0)}%</dd></div>
     <div><dt>随机种子</dt><dd>{values.seed}</dd></div>
    </dl>
    <button className="primary" disabled={busy||!reference} onClick={run}>{busy?'运行模拟并保存…':'运行并保存模拟实验 →'}</button>
    <p className="micro-note">结果为教学模拟；准确率指标只反映模拟设定下的共识效果，不代表真实测序或古 DNA 研究结论。</p>
   </aside>
  </div>

  {error&&<div role="alert" className="error"><strong>模拟未完成</strong><p>{error}</p></div>}
  {result?<div className="result-area">
   <div className="lab-result-head"><h2>损伤与重建对比</h2><span>已标为 SIMULATION · 参数与结果已保存</span></div>
   <Results result={result}/>
  </div>:!busy&&<div className="empty-state"><span>⌁</span><h2>准备运行模拟</h2><p>选择参考序列、调整参数后运行；结果会保存到研究成果档案，可重新打开。</p></div>}
 </section>;
}
