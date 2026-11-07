import {Component,lazy,Suspense,useEffect,useState,type ReactNode} from 'react';
import type {LabState} from './Workbench';
import{createRoot}from'react-dom/client';
import './style.css';
import './core.css';
import './workspace.css';
import './media.css';
import Core from './Core';
import './research.css';
import './unified.css';
import './interface.css';
import './studio.css';
import {pages,parseResearchHash,type ResearchMode} from './navigation';
// 重页面按需加载：首屏只带首页所需的代码
const Workbench=lazy(()=>import('./Workbench'));
const Archive=lazy(()=>import('./Archive'));
const ResearchArchive=lazy(()=>import('./ResearchArchive'));
const ReconstructionLab=lazy(()=>import('./ReconstructionLab'));
const ResearchWorkspace=lazy(()=>import('./ResearchWorkspace'));
const pageFallback=<div className="page-loading" role="status">正在载入页面…</div>;
import {ResearchProvider,ResearchContextBar,useResearch} from './ResearchContext';
import Login from './Login';
import {authStatus,UNAUTHORIZED_EVENT} from './auth';

const titles:Record<string,string>={
 中央研究大厅:'GENESIS · 基因组总览',
 序列分析:'序列分析 · GENESIS',
 恐龙档案馆:'恐龙档案馆 · GENESIS',
 虚拟重建:'虚拟重建 · GENESIS',
 研究成果:'研究成果 · GENESIS',
 研究工作台:'统一恐龙研究工作台 · GENESIS',
};

type BoundaryProps={children:ReactNode};
type BoundaryState={message:string};
class ErrorBoundary extends Component<BoundaryProps,BoundaryState>{
 constructor(props:BoundaryProps){super(props);this.state={message:''}}
 static getDerivedStateFromError(error:unknown){return{message:error instanceof Error?error.message:'未知错误'}}
 componentDidCatch(error:unknown){console.error('GENESIS 页面渲染失败',error)}
 render(){
  if(!this.state.message)return this.props.children;
  return <div className="app-shell core-page"><section className="observatory" aria-label="页面出错"><div className="observatory-stage"><section className="observatory-intro"><span className="observatory-status"><i/> 界面异常</span><h1>页面未能渲染</h1><p className="observatory-description">已保存的研究数据不受影响，刷新页面即可重新打开。若问题持续，请查看浏览器控制台并反馈错误信息。</p><p className="observatory-error"><code>{this.state.message}</code></p><button className="observatory-launch" onClick={()=>location.reload()}>重新加载 <span>↗</span></button></section></div></section></div>;
 }
}

function App(){
 const{project,loading:projectLoading}=useResearch();
 const initial=parseResearchHash(location.hash);
 const[page,setPage]=useState(initial.page);
 const[jobId,setJobId]=useState(initial.jobId);
 const[mode,setMode]=useState<ResearchMode|null>(initial.mode);
 const[state,setState]=useState<LabState>({fasta:'',project:'',confirmed:false,manifest:null,result:null});
 useEffect(()=>{setState(s=>({...s,project:project?.id||'',result:null}))},[project?.id]);
 const navigate=(value:string)=>{setPage(value);location.hash=value;window.scrollTo({top:0,behavior:'instant'})};
 useEffect(()=>{document.title=titles[page]||titles[pages[0]]},[page]);
 useEffect(()=>{const sync=()=>{const route=parseResearchHash(location.hash);setPage(route.page);setJobId(route.jobId);setMode(route.mode)};window.addEventListener('hashchange',sync);sync();return()=>window.removeEventListener('hashchange',sync)},[]);
 return <div className={page===pages[0]?'app-shell core-page genesis-interface':'app-shell open-research genesis-interface'}><header><a className="brand" href="#" onClick={()=>navigate(pages[0])}><svg viewBox="0 0 24 30" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true"><path d="M3 1c0 7 18 7 18 14S3 22 3 29M21 1c0 7-18 7-18 14s18 7 18 14"/><path d="M6 5h12M4 14h16M6 25h12M8 9h8M8 21h8" opacity=".5"/></svg>GENESIS</a><span>史前基因组研究平台</span><small>版本 0.3 · 数据持久化</small></header><nav aria-label="主要导航">{pages.map(x=><button aria-current={page===x?'page':undefined} className={page===x?'active':''} onClick={()=>navigate(x)} key={x}>{x}</button>)}</nav><main><Suspense fallback={pageFallback}>{page===pages[0]?<Core navigate={i=>navigate(pages[i])}/>:<><ResearchContextBar open={()=>navigate(pages[5])}/><fieldset className="research-route-fields" disabled={projectLoading}>{page===pages[1]?<Workbench initialMode={mode||'genome'} state={state} setState={setState}/>:page===pages[2]?<Archive openResearch={()=>navigate(pages[5])}/>:page===pages[3]?<ReconstructionLab key={project?.id||'unassigned'}/>:page===pages[4]?<ResearchArchive initialJobId={jobId}/>:<ResearchWorkspace navigate={i=>navigate(pages[i])}/>}</fieldset></>}</Suspense></main><footer>GENESIS / 史前生命基因与演化研究中心 <span>可复现 · 可追溯 · 尊重证据</span></footer></div>;
}

function AuthGate(){
 const[state,setState]=useState<'checking'|'ready'|'login'>('checking');
 useEffect(()=>{let alive=true;authStatus().then(s=>{if(!alive)return;setState(s.enabled&&!s.authenticated?'login':'ready')});return()=>{alive=false}},[]);
 useEffect(()=>{const onUnauthorized=()=>setState('login');window.addEventListener(UNAUTHORIZED_EVENT,onUnauthorized);return()=>window.removeEventListener(UNAUTHORIZED_EVENT,onUnauthorized)},[]);
 if(state==='checking')return <div className="auth-splash">正在验证访问权限…</div>;
 if(state==='login')return <Login onSuccess={()=>{setState('ready');location.reload()}}/>;
 return <ResearchProvider><App/></ResearchProvider>;
}

createRoot(document.getElementById('root')!).render(<ErrorBoundary><AuthGate/></ErrorBoundary>);
