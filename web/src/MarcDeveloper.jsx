import { useState, useEffect, useRef } from 'react';
import { ShieldCheck, Code2, Monitor, GitBranch, Loader2, Send, RefreshCw, Pause, Play, Trash2, ExternalLink } from 'lucide-react';

const BASE=import.meta.env.VITE_API_URL||'';
const root='/v1/concierge/developer';
async function api(path,token,body){
  const res=await fetch(BASE+root+path,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error(data.message||'Request failed ('+res.status+')');
  return data;
}
let googlePromise;
function googleLogin(){
  if(window.google?.accounts?.id)return Promise.resolve(window.google);
  if(!googlePromise)googlePromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
    script.onload=()=>resolve(window.google);script.onerror=()=>{googlePromise=null;script.remove();reject(Error('Google sign-in could not load.'));};
    document.head.appendChild(script);
  });
  return googlePromise;
}
const btn='inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium hover:bg-cream-100 disabled:opacity-40';
export default function MarcDeveloper(){
  const [config,setConfig]=useState(null),[token,setToken]=useState(''),[identity,setIdentity]=useState(null);
  const [session,setSession]=useState(null),[remembered,setRemembered]=useState(()=>sessionStorage.getItem('marc_workspace')||'');
  const [messages,setMessages]=useState([]),[input,setInput]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [proof,setProof]=useState(null),[activity,setActivity]=useState([]),[usage,setUsage]=useState(null);
  const [panel,setPanel]=useState('changes'),[diff,setDiff]=useState(null),[preview,setPreview]=useState(''),[external,setExternal]=useState(''),[port,setPort]=useState(5173);
  const signInEl=useRef(null),last=useRef(null);
  useEffect(()=>{api('/configuration').then(setConfig).catch(e=>setError(e.message));},[]);
  useEffect(()=>{
    if(!config?.enabled||identity||!signInEl.current)return;
    let active=true;
    googleLogin().then(g=>{
      if(!active||!signInEl.current)return;
      g.accounts.id.initialize({client_id:config.clientId,callback:async({credential})=>{
        if(!active)return;
        try{const data=await api('/identity',credential);if(active){setIdentity(data);setToken(credential);setError('');}}
        catch(e){if(active)setError(e.message);}
      },auto_select:false});
      g.accounts.id.renderButton(signInEl.current,{theme:'outline',size:'large',text:'signin_with'});
    }).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[config,identity]);
  useEffect(()=>{last.current?.scrollIntoView({behavior:'smooth',block:'end'});},[messages,activity]);
  async function perform(fn){
    if(busy)return;setBusy(true);setError('');
    try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  function remember(s){setSession(s);setRemembered(s.id);sessionStorage.setItem('marc_workspace',s.id);}
  const start=()=>perform(async()=>{
    if(!window.confirm('Create an isolated Linux workspace? Cloud compute and AI usage may incur charges. No production data or deployment is accessed.'))return;
    const data=await api('/workspace',token,{confirm:true});remember(data.result);setProof(data.governance);
  });
  const doAction=(action,opts={},id=session?.id||remembered)=>perform(async()=>{
    if(!id)return;
    if(action==='terminate'&&!window.confirm('Terminate this sandbox? Unexported edits may be lost.'))return;
    const data=await api('/workspace/'+id+'/action',token,{action,...(opts.port?{port:opts.port}:{}),...(action==='terminate'?{confirm:true}:{})});
    setProof(data.governance);
    if(action==='git_status'){setDiff(data.result);setPanel('changes');}
    else if(action==='preview'){
      const url=new URL(data.result.url);
      if(url.protocol!=='https:'||url.origin===window.location.origin)throw Error('Unexpected preview origin');
      if(opts.external){setExternal(url.href);}else{setPreview(url.href);setExternal('');setPanel('preview');}
    }else{
      remember(data.result);
      if(action==='pause'||action==='terminate'){setPreview('');setExternal('');}
      if(action==='terminate'&&data.result.state==='terminated'){sessionStorage.removeItem('marc_workspace');setRemembered('');setSession(null);setMessages([]);setDiff(null);setActivity([]);}
    }
  });
  const send=e=>{
    e.preventDefault();const text=input.trim();if(!text||!session||session.state!=='running')return;
    perform(async()=>{
      const history=[...messages,{role:'user',content:text}].slice(-20);setMessages(history);setInput('');
      const data=await api('/workspace/'+session.id+'/chat',token,{messages:history});
      setMessages([...history,{role:'assistant',content:data.reply}]);setActivity(data.activity||[]);setProof(data.governance);setUsage(data.usage);
    });
  };
  if(!config)return <section className="card-luxe p-8">{error||'Checking development access…'}</section>;
  if(!config.enabled)return <section className="card-luxe p-8 max-w-3xl">
    <div className="flex gap-3 items-center"><ShieldCheck className="w-7 h-7 text-burgundy-600"/><h2 className="text-xl font-semibold">Owner development</h2></div>
    <p className="mt-4 text-slate-600">This deployment has not enabled the governed cloud development service. Member concierge remains available. An administrator must connect verified owner identity, IGL signing, OpenRouter and the private cloud gateway before development can start.</p>
  </section>;
  if(!identity)return <section className="card-luxe p-8 max-w-2xl">
    <ShieldCheck className="w-8 h-8 text-burgundy-600"/><h2 className="text-xl font-semibold mt-3">Verify owner identity</h2>
    <p className="text-slate-600 my-4">Software changes require the registered owner's account. Your member sign-in does not grant development access.</p>
    <div ref={signInEl}/>{error&&<p role="alert" className="mt-3 text-red-700">{error}</p>}
  </section>;
  return <div className="space-y-4">
    <div className="card-luxe p-4 flex flex-wrap items-center justify-between gap-3">
      <div><div className="flex items-center gap-2 font-semibold text-slate-900"><ShieldCheck className="w-5 h-5 text-emerald-700"/> Verified owner · IGL governed</div><p className="text-xs text-slate-500 mt-1">{identity.model} · Isolated development only</p></div>
      <div className="flex flex-wrap gap-2 items-center">
        {session&&<span className="text-xs bg-cream-100 px-3 py-2 rounded-lg"><GitBranch className="inline w-3 h-3 mr-1"/>{session.state} · {session.branch?.slice(0,19)}…</span>}
        {!session&&<><button className="btn-primary" disabled={busy} onClick={start}>Start cloud workspace</button>{remembered&&<button className={btn} disabled={busy} onClick={()=>doAction('status')}>Reconnect workspace</button>}</>}
        {session&&<><button className={btn} disabled={busy} onClick={()=>doAction('status')}><RefreshCw size={15}/> Status</button>{session.state==='running'?<button className={btn} disabled={busy} onClick={()=>doAction('pause')}><Pause size={15}/> Pause</button>:<button className={btn} disabled={busy||!['paused','unknown'].includes(session.state)} onClick={()=>doAction('resume')}><Play size={15}/> Resume</button>}<button className={btn} disabled={busy} onClick={()=>doAction('terminate')}><Trash2 size={15}/> End workspace</button></>}
        <button className={btn} disabled={busy} onClick={()=>{setToken('');setIdentity(null);setSession(null);setMessages([]);setDiff(null);setProof(null);setActivity([]);setUsage(null);setPreview('');setExternal('');}}>Lock</button>
      </div>
    </div>
    {error&&<p role="alert" className="text-sm p-3 bg-red-50 rounded-lg text-red-700 border border-red-100">{error}</p>}
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <section className="card-luxe flex flex-col overflow-hidden" style={{height:'min(720px,75vh)',minHeight:460}}>
        <header className="p-4 border-b font-semibold flex items-center gap-2"><Code2 className="w-5 h-5 text-burgundy-700"/> MARC · Application developer</header>
        <div className="overflow-y-auto flex-1 p-4 space-y-4">
          <p className="text-sm text-slate-600">Tell MARC what you want to change in FreedomDRIVE. MARC can inspect and edit an isolated checkout, run tests, and start an application preview. Review changes before release.</p>
          {messages.map((m,i)=><div key={i} className={'whitespace-pre-wrap rounded-xl p-3 text-sm '+(m.role==='user'?'bg-burgundy-600 text-white ml-8':'bg-cream-100 mr-8')}>{m.content}</div>)}
          {activity.length>0&&<details className="text-xs text-slate-600"><summary className="cursor-pointer">Latest development activity ({activity.length})</summary>{activity.map((a,i)=><p className="py-1" key={i}>{a.ok?'✓':'×'} {a.name.replaceAll('_',' ')} {a.code||''}</p>)}</details>}
          {busy&&<p className="text-sm text-slate-600 flex items-center gap-2"><Loader2 size={16} className="animate-spin"/> Working in the governed environment…</p>}
          <div ref={last}/>
        </div>
        <form onSubmit={send} className="p-3 border-t flex gap-2"><textarea aria-label="Development request" placeholder="Describe an application change…" rows={2} className="input flex-1 resize-y" value={input} onChange={e=>setInput(e.target.value)} disabled={busy||session?.state!=='running'}/><button className="btn-primary" disabled={busy||!input.trim()||session?.state!=='running'} aria-label="Send request"><Send size={18}/></button></form>
        {usage&&<p className="px-3 pb-3 text-xs text-slate-500">Latest run: {usage.prompt_tokens+usage.completion_tokens} tokens {usage.cost!=null?'· $'+usage.cost.toFixed(5):'· cost not reported'}</p>}
      </section>
      <section className="card-luxe flex flex-col overflow-hidden" style={{height:'min(720px,75vh)',minHeight:460}}>
        <header className="p-3 border-b flex flex-wrap gap-2 items-center"><Monitor className="w-5 h-5 text-burgundy-700"/><span className="font-semibold mr-auto">Workbench</span>{[['changes','Changes'],['preview','Live preview'],['proof','Governance']].map(([id,label])=><button key={id} className={btn+(panel===id?' bg-cream-100 border-burgundy-300':'')} onClick={()=>setPanel(id)}>{label}</button>)}</header>
        {panel==='changes'&&<div className="flex-1 overflow-auto p-4"><button className={btn} disabled={busy||session?.state!=='running'} onClick={()=>doAction('git_status')}><RefreshCw size={15}/> Review actual Git changes</button>{diff?<pre className="whitespace-pre-wrap text-xs mt-4">{diff.status}{'\n\n'}{diff.diff||'No tracked diff.'}{'\n'}{diff.staged||''}</pre>:<p className="mt-4 text-sm text-slate-500">Review the sandbox branch after MARC makes changes. Nothing is pushed automatically.</p>}</div>}
        {panel==='preview'&&<div className="flex-1 flex flex-col min-h-0"><div className="p-3 flex flex-wrap gap-2 items-center border-b"><select aria-label="Development server port" className="input w-auto" value={port} onChange={e=>setPort(Number(e.target.value))}><option value={5173}>Vite · 5173</option><option value={4173}>Preview · 4173</option></select><button className={btn} disabled={busy||session?.state!=='running'} onClick={()=>doAction('preview',{port})}>Open preview</button><button className={btn} disabled={busy||session?.state!=='running'} onClick={()=>doAction('preview',{port,external:true})}>Get separate tab link</button>{external&&<a href={external} target="_blank" rel="noreferrer" className={btn}><ExternalLink size={14}/> Open secure link</a>}</div>{preview?<iframe title="Isolated FreedomDRIVE preview" src={preview} referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms" className="flex-1 w-full bg-white border-0"/>:<p className="p-4 text-sm text-slate-500">Ask MARC to start the development server. Open its private preview once it is running. Use only synthetic test data.</p>}</div>}
        {panel==='proof'&&<div className="p-4 overflow-auto flex-1"><h3 className="font-semibold">Latest governed run</h3><p className="text-xs text-slate-500 mt-2">Identity, repository, environment and action are checked before execution. Service-signed IGL receipts record the admitted calls.</p>{proof?<><p className="mt-3 text-sm">{proof.journal?.ok?'Journal chain verified':'Journal verification failed'} · {proof.receipts?.length||0} receipts</p><pre className="mt-3 text-xs whitespace-pre-wrap break-all">{JSON.stringify(proof,null,2)}</pre></>:<p className="mt-4 text-sm text-slate-500">No governed run yet.</p>}</div>}
      </section>
    </div>
  </div>;
}
