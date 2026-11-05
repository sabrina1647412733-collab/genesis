import {useEffect,useState} from 'react';
import Workbench,{type LabState} from './Workbench';
import{createRoot}from'react-dom/client';
import ResearchArchive from './ResearchArchive';
import ReconstructionLab from './ReconstructionLab';
import Archive from './Archive';
import './style.css';
import './core.css';
import './workspace.css';
import './media.css';
import Core from './Core';
const pages=['中央研究大厅','基因实验室','演化研究','恐龙档案馆','虚拟重建','研究成果'];
function currentPage(){try{const value=decodeURIComponent(location.hash.slice(1));return pages.includes(value)?value:pages[0]}catch{return pages[0]}}
function App(){
 const[page,setPage]=useState(currentPage);
 const[state,setState]=useState<LabState>({fasta:'',project:'',confirmed:false,manifest:null,result:null});
 const navigate=(value:string)=>{setPage(value);location.hash=value;window.scrollTo({top:0,behavior:'instant'})};
 useEffect(()=>{const sync=()=>setPage(currentPage());window.addEventListener('hashchange',sync);sync();return()=>window.removeEventListener('hashchange',sync)},[]);
 return <div className={page===pages[0]?'app-shell core-page':'app-shell'}><header><a className="brand" href="#" onClick={()=>navigate(pages[0])}><svg viewBox="0 0 24 30" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true"><path d="M3 1c0 7 18 7 18 14S3 22 3 29M21 1c0 7-18 7-18 14s18 7 18 14"/><path d="M6 5h12M4 14h16M6 25h12M8 9h8M8 21h8" opacity=".5"/></svg>GENESIS</a><span>PREHISTORIC GENOMICS / RESEARCH PLATFORM</span><small>V 0.3 · PERSISTENT RESEARCH</small></header><nav aria-label="主要导航">{pages.map(x=><button aria-current={page===x?'page':undefined} className={page===x?'active':''} onClick={()=>navigate(x)} key={x}>{x}</button>)}</nav><main>{page===pages[0]?<Core navigate={i=>navigate(pages[i])}/>:page===pages[1]||page===pages[2]?<Workbench mode={page===pages[2]?'evolution':'genome'} state={state} setState={setState}/>:page===pages[3]?<Archive/>:page===pages[5]?<ResearchArchive/>:<ReconstructionLab/>}</main><footer>GENESIS / 史前生命基因与演化研究中心 <span>可复现 · 可追溯 · 尊重证据</span></footer></div>
}createRoot(document.getElementById('root')!).render(<App/>);


