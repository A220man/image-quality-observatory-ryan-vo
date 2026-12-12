import {ExportLink} from './ExportLink';
import {useEffect,useState,type FormEvent} from 'react';
import {api,ApiError,setCsrf,type User,type ImageRow,type Policy,type Group,type Cluster,type Advice,type DatasetDistribution,type DriftComparison,type KSResult,type MetricStats,type FailureFrequency,type WebhookConfig,type WebhookDelivery} from './api';

const policyLabels:Record<keyof Policy,string>={blur_min:'Minimum sharpness',luma_min:'Minimum luminance',luma_max:'Maximum luminance',clip_max:'Maximum clipped fraction',contrast_min:'Minimum contrast',review_margin:'Review margin'};

function Badge({label, variant}:{label:string;variant:'accept'|'reject'|'review'}){
  return <span className={'badge '+variant}>{label}</span>;
}

function DriftTab({driftBatchA, driftBatchB, setDriftBatchA, setDriftBatchB, loadDrift, drift, busy}:{
  driftBatchA:string;driftBatchB:string;setDriftBatchA:(v:string)=>void;setDriftBatchB:(v:string)=>void;
  loadDrift:()=>void;drift:DriftComparison|null;busy:boolean
}){
  if(!drift) return <form onSubmit={e=>{e.preventDefault();loadDrift()}}><label>Batch A<input value={driftBatchA} onChange={e=>setDriftBatchA(e.target.value)} placeholder="Batch name" required/></label><label>Batch B<input value={driftBatchB} onChange={e=>setDriftBatchB(e.target.value)} placeholder="Batch name" required/></label><button disabled={busy||!driftBatchA.trim()||!driftBatchB.trim()} type="submit">Compare</button></form>;

  const driftBadge = drift.overall_drift ? 'reject' : 'accept';
  const driftLabel = drift.overall_drift ? 'Detected' : 'None';

  const ksRows = drift.ks_results.map((ks:KSResult,i)=>{
    if(ks.sample_a_count===0||ks.sample_b_count===0) return null;
    const ksVariant = ks.drift_detected ? 'reject' : 'accept';
    const ksLabel = ks.drift_detected ? 'Yes' : 'No';
    return <tr key={i}><td>{ks.metric}</td><td>{ks.statistic.toFixed(4)}</td><td>{ks.p_value.toFixed(4)}</td><td>{ks.sample_a_count}</td><td>{ks.sample_b_count}</td><td><Badge label={ksLabel} variant={ksVariant}/></td></tr>;
  });

  return (
    <>
      <form onSubmit={e=>{e.preventDefault();loadDrift()}}>
        <label>Batch A<input value={driftBatchA} onChange={e=>setDriftBatchA(e.target.value)} placeholder="Batch name" required/></label>
        <label>Batch B<input value={driftBatchB} onChange={e=>setDriftBatchB(e.target.value)} placeholder="Batch name" required/></label>
        <button disabled={busy||!driftBatchA.trim()||!driftBatchB.trim()} type="submit">Compare</button>
      </form>
      <div className="health-badge-row">
        <Badge label={'Drift: '+driftLabel} variant={driftBadge}/>
        <span>Batch A: {drift.batch_a} ({drift.total_a} images)</span>
        <span>Batch B: {drift.batch_b} ({drift.total_b} images)</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Metric</th><th>KS Statistic</th><th>P-value</th><th>Batch A count</th><th>Batch B count</th><th>Drift</th></tr></thead>
          <tbody>{ksRows}</tbody>
        </table>
      </div>
      <p className="muted">P-value &lt; 0.05 indicates statistically significant distribution drift.</p>
    </>
  );
}

function WebhooksTab({webhooks,setWebhooks,webhookForm,setWebhookForm,editingWebhookId,setEditingWebhookId,testBatch,setTestBatch,testCategory,setTestCategory,busy,setNotice,setError}:{
  webhooks:WebhookConfig[];setWebhooks:React.Dispatch<React.SetStateAction<WebhookConfig[]>>;
  webhookForm:{url:string;secret:string;categories:Record<string,number>;enabled:boolean};
  setWebhookForm:React.Dispatch<React.SetStateAction<{url:string;secret:string;categories:Record<string,number>;enabled:boolean}>>;
  editingWebhookId:string|null;setEditingWebhookId:React.Dispatch<React.SetStateAction<string|null>>;
  testBatch:string;setTestBatch:React.Dispatch<React.SetStateAction<string>>;
  testCategory:string;setTestCategory:React.Dispatch<React.SetStateAction<string>>;
  busy:boolean;setNotice:React.Dispatch<React.SetStateAction<string>>;setError:React.Dispatch<React.SetStateAction<string>>;
}){
  async function loadWebhooks(){const data=await api<{webhooks:WebhookConfig[]}>('/webhooks');setWebhooks(data.webhooks)}
  async function handleSubmit(e:FormEvent<HTMLFormElement>){e.preventDefault();try{if(editingWebhookId){await api(`/webhooks/${editingWebhookId}`,{method:'PATCH',body:JSON.stringify(webhookForm)})}else{await api('/webhooks',{method:'POST',body:JSON.stringify(webhookForm)})}setNotice(editingWebhookId?'Webhook updated':'Webhook created');setWebhookForm({url:'',secret:'',categories:{'default':0.1},enabled:true});setEditingWebhookId(null);await loadWebhooks()}catch(e){setError(e instanceof Error?e.message:'Failed to save webhook')}}
  async function handleEdit(w:WebhookConfig){setWebhookForm({url:w.url,secret:'',categories:w.categories,enabled:w.enabled});setEditingWebhookId(w.id)}
  async function handleDelete(id:string){if(!confirm('Delete this webhook?'))return;try{await api(`/webhooks/${id}`,{method:'DELETE'});setNotice('Webhook deleted');await loadWebhooks()}catch(e){setError(e instanceof Error?e.message:'Failed to delete webhook')}}
  async function handleTest(id:string){try{const result=await api<{delivery:{status_code:number|null;response_body:string|null;error:string|null}}>(`/webhooks/${id}/test`,{method:'POST',body:JSON.stringify({batch:testBatch,category:testCategory})});setNotice(`Test delivery: ${result.delivery.status_code??'failed'} ${result.delivery.error??''}`)}catch(e){setError(e instanceof Error?e.message:'Test failed')}}

  return(
    <section>
      <h2>Webhook configurations</h2>
      <p>Configure webhook endpoints to receive quarantine notifications when batch rejection rates exceed thresholds.</p>
      <form onSubmit={handleSubmit} style={{display:'grid',gap:'0.5rem',maxWidth:'600px',marginBottom:'2rem'}}>
        <label>URL<input type="url" required disabled={busy} value={webhookForm.url} onChange={e=>setWebhookForm({...webhookForm,url:e.target.value})} placeholder="https://example.com/webhook"/></label>
        <label>Secret (min 16 chars)<input type="password" required disabled={busy} minLength={16} value={webhookForm.secret} onChange={e=>setWebhookForm({...webhookForm,secret:e.target.value})} placeholder="HMAC signing secret"/></label>
        <label>Categories (JSON)<textarea disabled={busy} value={JSON.stringify(webhookForm.categories,null,2)} onChange={e=>{try{setWebhookForm({...webhookForm,categories:JSON.parse(e.target.value)})}catch{}}}/></label>
        <label><input type="checkbox" checked={webhookForm.enabled} onChange={e=>setWebhookForm({...webhookForm,enabled:e.target.checked})}/> Enabled</label>
        <div style={{display:'flex',gap:'0.5rem'}}>
          <button type="submit" disabled={busy}>{editingWebhookId?'Update':'Create'} webhook</button>
          {editingWebhookId&&<button type="button" onClick={()=>{setWebhookForm({url:'',secret:'',categories:{'default':0.1},enabled:true});setEditingWebhookId(null)}}>Cancel</button>}
        </div>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>URL</th><th>Categories</th><th>Enabled</th><th>Created</th><th>Actions</th></tr></thead>
          <tbody>{webhooks.map(w=><tr key={w.id}><td>{w.url}</td><td><pre>{JSON.stringify(w.categories,null,2)}</pre></td><td>{w.enabled?'Yes':'No'}</td><td>{new Date(w.created_at*1000).toLocaleString()}</td><td><button disabled={busy} onClick={()=>handleEdit(w)}>Edit</button><button disabled={busy} onClick={()=>handleDelete(w.id)} style={{marginLeft:'0.5rem'}}>Delete</button><button disabled={busy} onClick={()=>handleTest(w.id)} style={{marginLeft:'0.5rem'}}>Test</button></td></tr>)}</tbody>
        </table>
      </div>
      {webhooks.length===0&&<p className="muted">No webhooks configured.</p>}
      <hr style={{margin:'2rem 0'}} />
      <h3>Test webhook delivery</h3>
      <p>Send a test quarantine event to a specific webhook.</p>
      <form onSubmit={e=>{e.preventDefault();if(webhooks.length===0){setError('No webhooks configured');return}const w=webhooks[0];handleTest(w.id)}} style={{display:'flex',gap:'0.5rem',flexWrap:'wrap',alignItems:'flex-end'}}>
        <label>Batch<input type="text" value={testBatch} onChange={e=>setTestBatch(e.target.value)} placeholder="batch-name" required/></label>
        <label>Category<input type="text" value={testCategory} onChange={e=>setTestCategory(e.target.value)} placeholder="default" required/></label>
        <button disabled={busy||webhooks.length===0} type="submit">Test first webhook</button>
      </form>
    </section>
  )
}

export function App(){
 const [user,setUser]=useState<User|null>(null),[loading,setLoading]=useState(true),[mode,setMode]=useState('oidc');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[tab,setTab]=useState('Review');
 const [rows,setRows]=useState<ImageRow[]>([]),[total,setTotal]=useState(0),[offset,setOffset]=useState(0);
 const [batch,setBatch]=useState(''),[filter,setFilter]=useState(''),[decision,setDecision]=useState('');
 const [policy,setPolicy]=useState<Policy|null>(null),[groups,setGroups]=useState<Group[]>([]),[clusters,setClusters]=useState<Cluster[]>([]);
 const [advice,setAdvice]=useState<Advice|null>(null),[analysis,setAnalysis]=useState<unknown>(null),[audit,setAudit]=useState<unknown[]>([]);
 const [dist,setDist]=useState<DatasetDistribution|null>(null);
 const [drift,setDrift]=useState<DriftComparison|null>(null);
 const [driftBatchA,setDriftBatchA]=useState(''),[driftBatchB,setDriftBatchB]=useState('');
 const [webhooks,setWebhooks]=useState<WebhookConfig[]>([]),[webhookDeliveries,setWebhookDeliveries]=useState<WebhookDelivery[]>([]);
 const [webhookForm,setWebhookForm]=useState<{url:string;secret:string;categories:Record<string,number>;enabled:boolean}>({url:'',secret:'',categories:{'default':0.1},enabled:true});
 const [editingWebhookId,setEditingWebhookId]=useState<string|null>(null);
 const [testBatch,setTestBatch]=useState(''),[testCategory,setTestCategory]=useState('default');
 const [calibration,setCalibration]=useState<{suggested_policy:Policy;notes:Record<string,string>;sample_count:number;before:Record<string,number>;after:Record<string,number>}|null>(null);
 const admin=user?.roles.includes('admin'),reviewer=admin||user?.roles.includes('reviewer');
 function acceptUser(value:User){setCsrf(value.csrf_token);setUser(value)}
 async function task(fn:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(e instanceof Error?e.message:'Unexpected error');if(e instanceof ApiError&&e.status===401){setUser(null);setCsrf('')}}finally{setBusy(false)}}
 async function loadRows(page=offset,selected=filter,status=decision){const q=new URLSearchParams({limit:'25',offset:String(page)});if(selected)q.set('batch',selected);if(status)q.set('decision',status);const data=await api<{items:ImageRow[];total:number}>('/images?'+q);setRows(data.items);setTotal(data.total);setOffset(page)}
 const batchQuery=filter?'?batch='+encodeURIComponent(filter):'';
 useEffect(()=>{(async()=>{try{setMode((await api<{mode:string}>('/auth/mode')).mode);try{acceptUser(await api<User>('/auth/me'))}catch(e){if(!(e instanceof ApiError&&e.status===401))throw e}}catch(e){setError(String(e))}finally{setLoading(false)}})()},[]);
 useEffect(()=>{if(user)void task(async()=>{await loadRows(0);setPolicy(await api<Policy>('/policy'))})},[user]);
 async function upload(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;const input=form.elements.namedItem('images') as HTMLInputElement;const files=Array.from(input.files??[]);if(!files.length)return;await task(async()=>{let created=0,duplicates=0;const failures:string[]=[];for(const file of files){const data=new FormData();data.set('file',file);data.set('batch',batch.trim()||'default');try{const result=await api<{created:boolean}>('/images',{method:'POST',body:data});result.created?created++:duplicates++}catch(e){failures.push(`${file.name}: ${e instanceof Error?e.message:String(e)}`)}}await loadRows(0);setNotice(`${created} imported; ${duplicates} already present.`);if(failures.length)setError(failures.join('\n'));})}
 async function showTab(next:string){setTab(next);setAnalysis(null);setDrift(null);await task(async()=>{if(next==='Analysis'){const [g,c,d]=await Promise.all([api<{groups:Group[]}>('/analysis/groups'+batchQuery),api<{clusters:Cluster[]}>('/analysis/clusters'+batchQuery),api<DatasetDistribution>('/analysis/distribution'+batchQuery)]);setGroups(g.groups);setClusters(c.clusters);setDist(d)}if(next==='Audit'){setAudit((await api<{events:unknown[]}>('/audit')).events)}if(next==='Webhooks'){setWebhooks((await api<{webhooks:WebhookConfig[]}>('/webhooks')).webhooks)}})}
 async function loadDrift(){if(!driftBatchA.trim()||!driftBatchB.trim())return;await task(async()=>{const d=await api<DriftComparison>(`/analysis/drift?batch_a=${encodeURIComponent(driftBatchA)}&batch_b=${encodeURIComponent(driftBatchB)}`);setDrift(d)})}
 async function runCalibration(){await task(async()=>{const result=await api<{suggested_policy:Policy;notes:Record<string,string>;sample_count:number;before:Record<string,number>;after:Record<string,number>}>(`/analysis/calibrate${batchQuery}`,{method:'POST'});setCalibration(result)})}
 async function applySuggestedPolicy(){await task(async()=>{if(!calibration)return;await api('/policy',{method:'PUT',body:JSON.stringify(calibration.suggested_policy)});const newPolicy=await api<Policy>('/policy');setNotice('Suggested policy applied');setPolicy(newPolicy);setCalibration(null)})}

async function dismissCalibration(){await task(async()=>{if(!calibration){return;}setNotice('Calibration dismissed');setCalibration(null)})}
 if(loading)return <main><p role="status">Loading session…</p></main>;
 return <><header><div><span className="eyebrow">DATASET OPERATIONS / RYAN VO</span><h1>Image Quality Observatory</h1><p>Find weak images. Understand patterns. Review with evidence.</p></div>{user&&<div className="identity"><span>{user.username} · {user.roles.join(', ')}</span><button disabled={busy} onClick={()=>void task(async()=>{await api('/auth/logout',{method:'POST'});setCsrf('');setUser(null);setRows([])})}>Sign out</button></div>}</header>
 <main>{error&&<div role="alert" className="error">{error}</div>}{notice&&<div role="status" className="notice">{notice}</div>}
 {!user?<section className="login"><h2>Review your image datasets</h2><p>Measure sharpness, exposure and contrast. Group quality failures, label examples and calibrate a review policy.</p>{mode==='demo'?<><p>Local demo session — development only.</p><button disabled={busy} onClick={()=>void task(async()=>acceptUser(await api<User>('/auth/demo',{method:'POST'})))}>Enter local workspace</button></>:<a className="button" href="/api/auth/login">Sign in with your organization</a>}</section>:<>
 <nav aria-label="Workspace">{['Review','Analysis','Drift','Policy',...(admin?['Audit','Webhooks']:[])].map(name=><button key={name} aria-current={tab===name?'page':undefined} disabled={busy} onClick={()=>void showTab(name)}>{name}</button>)}</nav>
 <form className="filters" onSubmit={e=>{e.preventDefault();void task(async()=>{await loadRows(0,batch,decision);setFilter(batch);setAdvice(null);setAnalysis(null);setDist(null);setDrift(null);setTab('Review')})}}><label>Batch<input value={batch} onChange={e=>setBatch(e.target.value)} maxLength={100} placeholder="All batches"/></label><label>Decision<select value={decision} onChange={e=>setDecision(e.target.value)}><option value="">All decisions</option>{['accept','review','reject'].map(d=><option key={d}>{d}</option>)}</select></label><button disabled={busy}>Apply filters</button><span className="muted">Analysis scope: {filter||'all batches'}</span></form>
 {tab==='Review'&&<><section><h2>Image review queue <span className="count">{total}</span></h2>{reviewer&&<form className="upload" onSubmit={upload}><label>Import images into {batch.trim()||'default'}<input name="images" type="file" accept="image/*" multiple required/></label><button disabled={busy}>Measure & import</button></form>}<ExportLink batch={filter}/><p className="muted">Images are measured in memory. Only metrics and metadata are retained.</p><div className="table-wrap"><table><thead><tr><th>Image</th><th>Decision</th><th>Quality</th><th>Failed checks</th><th>Human label</th>{admin&&<th>Manage</th>}</tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><strong>{row.filename}</strong><small>{row.width} × {row.height} · {row.batch}</small></td><td><Badge label={row.decision} variant={row.decision}/></td><td>{row.quality_score.toFixed(3)}</td><td>{row.failed_checks.join(', ')||'—'}</td><td>{row.human_label||<span className="muted">—</span>}</td>{admin&&<td><button disabled={busy} onClick={()=>void task(async()=>{await api(`/images/${row.id}`,{method:'DELETE'});await loadRows(offset)})}>Delete</button></td>}</tr>)}</tbody></table></div></section>
 {rows.length===0&&<p className="muted">No images in this batch.</p>}
 {reviewer&&<section><h2>Label an image</h2><p>Labels are used to calibrate the policy. Select an image above, then set a label.</p><form onSubmit={e=>{e.preventDefault();const id=parseInt(document.getElementById('label-image-id') as HTMLInputElement).value;const label=(document.getElementById('label-value') as HTMLSelectElement).value as 'good'|'bad';if(!id||!label)return;void task(async()=>{await api(`/images/${id}/label`,{method:'PATCH',body:JSON.stringify({label})});await loadRows(offset);setNotice('Label saved')})}}><label>Image ID<input id="label-image-id" type="number" min="1" required/></label><label>Label<select id="label-value" required><option value="">—</option><option value="good">Good</option><option value="bad">Bad</option></select></label><button disabled={busy} type="submit">Save label</button></form></section>}
 <section><h2>Policy advice</h2>{advice?<pre>{JSON.stringify(advice,null,2)}</pre>:<button disabled={busy} onClick={()=>void task(async()=>{const a=await api<Advice>('/analysis/advice'+batchQuery,{method:'POST'});setAdvice(a)})}>Generate advice</button>}</section>}>}
 {tab==='Analysis'&&<><section><h2>Quality distribution & health</h2>{dist&&dist.total_images>0?<><div className="health-badge-row"><Badge label={'Health: '+dist.health_status} variant={dist.health_status==='healthy'?'accept':dist.health_status==='critical'?'reject':'review'}/><span>Pass: {(dist.decisions.accept_rate*100).toFixed(1)}%</span><span>Review: {(dist.decisions.review_rate*100).toFixed(1)}%</span><span>Reject: {(dist.decisions.reject_rate*100).toFixed(1)}%</span>{dist.labels.agreement_rate!==null&&<span>Label agreement: {(dist.labels.agreement_rate*100).toFixed(1)}%</span>}</div><div className="table-wrap"><table><thead><tr><th>Metric</th><th>Mean ± Std</th><th>Median (IQR)</th><th>Min – Max</th><th>p10 – p90</th></tr></thead><tbody>{(Object.entries(dist.metrics) as [string,MetricStats][]).map(([name,stats])=><tr key={name}><td>{name}</td><td>{stats.mean.toFixed(3)} ± {stats.std.toFixed(3)}</td><td>{stats.median.toFixed(3)} ({stats.q1.toFixed(3)}–{stats.q3.toFixed(3)})</td><td>{stats.min.toFixed(3)} – {stats.max.toFixed(3)}</td><td>{stats.p10.toFixed(3)} – {stats.p90.toFixed(3)}</td></tr>)}</tbody></table></div><div className="table-wrap"><table><thead><tr><th>Failure type</th><th>Count</th><th>Rate</th></tr></thead><tbody>{Object.entries(dist.failure_frequency).map(([name,freq])=><tr key={name}><td>{name}</td><td>{freq.count}</td><td>{(freq.rate*100).toFixed(1)}%</td></tr>)}</tbody></table></div></>:<p className="muted">No images in this batch.</p>}</section>
 <section><h2>Failure signature groups</h2>{groups.length>0?<div className="table-wrap"><table><thead><tr><th>Group</th><th>Count</th><th>Avg quality</th><th>Dominant failures</th></tr></thead><tbody>{groups.map(g=>{const dominant=freqToEntries(g.failure_frequency).slice(0,2).map(e=>`${e[0]} (${e[1]})`).join(', ');return <tr key={g.id}><td>{g.id}</td><td>{g.count}</td><td>{g.avg_quality.toFixed(3)}</td><td>{dominant||'—'}</td></tr>})}</tbody></table></div>:<p className="muted">No groups found.</p>}</section>
 <section><h2>Quality clusters (k-means)</h2>{clusters.length>0?<div className="table-wrap"><table><thead><tr><th>Cluster</th><th>Count</th><th>Centroid quality</th><th>Centroid metrics</th></tr></thead><tbody>{clusters.map(c=>{const metrics=Object.entries(c.centroid_metrics).map(([k,v])=>`${k}:${v.toFixed(3)}`).join(', ');return <tr key={c.id}><td>{c.id}</td><td>{c.count}</td><td>{c.centroid_quality.toFixed(3)}</td><td>{metrics}</td></tr>})}</tbody></table></div>:<p className="muted">No clusters found.</p>}</section>}>}
 {tab==='Drift'&&<section><h2>Dataset drift comparison</h2><p>Compare quality distributions between two batches using two-sample Kolmogorov-Smirnov tests.</p><DriftTab driftBatchA={driftBatchA} driftBatchB={driftBatchB} setDriftBatchA={setDriftBatchA} setDriftBatchB={setDriftBatchB} loadDrift={loadDrift} drift={drift} busy={busy}/></section>}
{tab==='Policy'&&policy&&<section><h2>Quality policy</h2><p>Saving re-evaluates every retained image and records an audit event. Human labels stay unchanged.</p><div style={{display:'flex',gap:'0.5rem',marginBottom:'1rem',flexWrap:'wrap'}}><button disabled={busy||!reviewer} onClick={runCalibration}>Suggest policy from labels</button>{admin&&<button disabled={busy}>Save policy</button>}{!admin&&<p>Only administrators can save policy changes.</p>}<button disabled={busy} onClick={dismissCalibration}>Dismiss</button>
  {admin&&<button disabled={busy} onClick={applySuggestedPolicy}>Apply suggested policy</button>}</div>{calibration&&<div style={{marginBottom:'1rem',padding:'1rem',background:'#f5f5f5',borderRadius:'4px'}}><h3>Suggested policy (from {calibration.sample_count} labeled images)</h3><p><strong>Training-set performance:</strong> Before F1={calibration.before.f1?.toFixed(3)} After F1={calibration.after.f1?.toFixed(3)}</p><div className="table-wrap"><table><thead><tr><th>Check</th><th>Current</th><th>Suggested</th><th>Note</th></tr></thead><tbody>{Object.entries(calibration.suggested_policy).map(([k,v])=><tr key={k}><td>{policyLabels[k as keyof Policy]}</td><td>{policy[k].toFixed(3)}</td><td>{v.toFixed(3)}</td><td className="muted">{calibration.notes[k]||'—'}</td></tr>)}</tbody></table></div>{admin&&<button disabled={busy} onClick={applySuggestedPolicy} style={{marginTop:'0.5rem'}}>Apply suggested policy</button>}<button disabled={busy} onClick={()=>setCalibration(null)} style={{marginTop:'0.5rem',marginLeft:'0.5rem'}}>Dismiss</button></div>}<section><h2>Current policy thresholds</h2><div className="table-wrap"><table><thead><tr><th>Check</th><th>Threshold</th></tr></thead><tbody>{(Object.entries(policy) as [keyof Policy,number][]).map(([k,v])=><tr key={k}><td>{policyLabels[k]}</td><td>{v.toFixed(3)}</td></tr>)}</tbody></table></div></section>}
 {tab==='Audit'&&admin&&<section><h2>Audit trail</h2><p>Latest 100 events, including retained records of deleted images.</p><pre>{JSON.stringify(audit,null,2)}</pre></section>}
 {tab==='Webhooks'&&admin&&<WebhooksTab webhooks={webhooks} setWebhooks={setWebhooks} webhookForm={webhookForm} setWebhookForm={setWebhookForm} editingWebhookId={editingWebhookId} setEditingWebhookId={setEditingWebhookId} testBatch={testBatch} setTestBatch={setTestBatch} testCategory={testCategory} setTestCategory={setTestCategory} busy={busy} setNotice={setNotice} setError={setError} />}
 </>}{busy&&<p role="status" className="working">Working…</p>}</main><footer>Built by Ryan Vo · <a href="mailto:ryandtvo@gmail.com">ryandtvo@gmail.com</a> · v1.0.0</footer></>;
}

function freqToEntries(freq:Record<string,{count:number;rate:number}>):[string,number][]{return Object.entries(freq).sort((a,b)=>b[1].count-a[1].count)}
