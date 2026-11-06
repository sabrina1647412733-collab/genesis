export const pages=['中央研究大厅','基因实验室','演化研究','恐龙档案馆','虚拟重建','研究成果','研究工作台'];
export function parseResearchHash(hash:string){
 try{
  const [raw,query='']=hash.replace(/^#/,'').split('?');
  const page=decodeURIComponent(raw);const job=new URLSearchParams(query).get('job');
  return {page:pages.includes(page)?page:pages[0],jobId:page==='研究成果'&&job&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(job)?job:null};
 }catch{return{page:pages[0],jobId:null}}
}
