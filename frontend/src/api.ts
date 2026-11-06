export async function api(url:string,options?:RequestInit){
 const response=await fetch(url,options);let data;
 try{data=await response.json()}catch{throw Error('服务返回无效响应，请检查数据库连接')}
 if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:data.detail?.message||'请求失败');
 return data;
}
