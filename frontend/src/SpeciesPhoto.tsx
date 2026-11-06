import {useEffect,useId,useRef,useState} from 'react';
import media from './data/species-media.json';
import CladeDrawing from './CladeDrawing';
export const hasSpeciesPhoto=(name:string)=>media.some(entry=>entry.species===name);

export default function SpeciesPhoto({scientificName,compact=false,clade}:{scientificName:string;compact?:boolean;clade?:string|null}){
 const item=media.find(entry=>entry.species===scientificName);
 const [open,setOpen]=useState(false),[failed,setFailed]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),title=useId();
 useEffect(()=>{setFailed(false);setOpen(false)},[scientificName]);
 useEffect(()=>{const node=dialog.current;if(!node)return;if(open&&!node.open)node.showModal();else if(!open&&node.open)node.close()},[open]);
 if(!item)return compact?<div className="photo-unavailable">暂无可用图源</div>:<CladeDrawing clade={clade}/>;
 return <>
  <figure className={`species-photo${compact?' compact':''}`}>
   <button className="species-photo-open" aria-label={`查看${scientificName}大图与图片来源`} onClick={()=>setOpen(true)}>
    {failed?<span className="photo-unavailable">图片暂不可用 · 查看来源</span>:<img src={item.src} alt={item.caption} width={item.width} height={item.height} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>}
    <span className="photo-kind">{item.kind}</span><span className="photo-expand" aria-hidden="true">↗</span>
   </button>
   <figcaption><span>{item.author} · {item.license}</span><button onClick={()=>setOpen(true)} aria-label={`查看${scientificName}图片署名与授权`}>图片来源 ↗</button></figcaption>
  </figure>
  <dialog className="photo-dialog" ref={dialog} aria-labelledby={title} onCancel={()=>setOpen(false)} onClose={()=>setOpen(false)}>
   {open&&<><header><div><label>MUSEUM IMAGE / VISUAL RECORD</label><h2 id={title}>{scientificName}</h2></div><button autoFocus onClick={()=>setOpen(false)} aria-label="关闭图片大图">关闭 ×</button></header><div className="photo-full"><img src={item.src} alt={item.caption} width={item.width} height={item.height}/></div><p>{item.caption}</p><div className="photo-attribution"><span>摄影／版权：{item.author}</span><a href={item.source} target="_blank" rel="noreferrer">Wikimedia 原始图片说明 ↗</a><a href={item.licenseUrl} target="_blank" rel="noreferrer">{item.license} 授权 ↗</a></div><p className="photo-disclaimer">卡片使用缩略图、裁切及轻度去饱和；大图保留完整画面。图片按原授权提供，不作为 DNA、测序或种级鉴定证据。</p></>}
  </dialog>
 </>;
}
