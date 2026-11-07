import {useEffect,useRef,useState} from 'react';
import {login} from './auth';
import './login.css';

export default function Login({onSuccess}:{onSuccess:()=>void}){
 const[password,setPassword]=useState('');
 const[busy,setBusy]=useState(false);
 const[error,setError]=useState('');
 const input=useRef<HTMLInputElement>(null);

 useEffect(()=>{input.current?.focus()},[]);

 async function submit(event:React.FormEvent){
  event.preventDefault();
  if(busy||!password)return;
  setBusy(true);setError('');
  try{
   await login(password);
   onSuccess();
  }catch(e){
   setError((e as Error).message||'登录失败');
   setPassword('');
   input.current?.focus();
  }finally{
   setBusy(false);
  }
 }

 return <div className="login-screen">
  <form className="login-card" onSubmit={submit}>
   <div className="login-brand">
    <svg viewBox="0 0 24 30" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
     <path d="M3 1c0 7 18 7 18 14S3 22 3 29M21 1c0 7-18 7-18 14s18 7 18 14"/>
     <path d="M6 5h12M4 14h16M6 25h12M8 9h8M8 21h8" opacity=".5"/>
    </svg>
    <span>GENESIS</span>
   </div>
   <h1>访问验证</h1>
   <p className="login-note">本平台为单用户研究环境，请输入部署时设置的访问密码。数据与实验记录不会对外公开。</p>
   <label className="login-field">
    <span>访问密码</span>
    <input ref={input} type="password" value={password} autoComplete="current-password"
      onChange={e=>{setPassword(e.target.value);setError('')}} disabled={busy}
      aria-invalid={!!error} aria-describedby={error?'login-error':undefined} placeholder="输入密码"/>
   </label>
   {error&&<p className="login-error" id="login-error" role="alert">{error}</p>}
   <button className="primary login-submit" type="submit" disabled={busy||!password}>{busy?'正在验证…':'进入平台'}</button>
   <p className="login-foot">GENESIS · 史前生命基因与演化研究中心</p>
  </form>
 </div>;
}
