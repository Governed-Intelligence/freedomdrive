import { chromium } from 'playwright';
import { mkdir, access } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
const browser = await chromium.launch({headless:true});
const page = await browser.newPage({viewport:{width:1800,height:1060},deviceScaleFactor:1});
const id='00000000-0000-4000-8000-000000000001';
const member={id,first_name:'Mark',last_name:'(sample)',member_number:'VISUAL PREVIEW'};
const workspace={id,repo:'https://github.com/governed-intelligence/freedomdrive.git',branch:'adaptai/'+id,state:'running'};
const proof={journal:{ok:true,length:3,head:'illustrative digest (not a signed receipt)'},receipts:[{action:'read_file',traceId:'VISUAL-FIXTURE-ONLY'},{action:'write_file',traceId:'VISUAL-FIXTURE-ONLY'},{action:'run_command',traceId:'VISUAL-FIXTURE-ONLY'}]};
await mkdir('../docs/marc-visual-review',{recursive:true});
await page.addInitScript(({id})=>{
  localStorage.setItem('fs_token','VISUAL_TEST_ONLY');
  localStorage.setItem('fs_member_id',id);
  window.google={accounts:{id:{
    initialize(opts){window.__visualFixtureCallback=opts.callback;},
    renderButton(el){const b=document.createElement('button');b.textContent='Sign in with Google (visual test)';b.style.cssText='border:1px solid #dadce0;border-radius:4px;padding:12px 24px;background:white;font-size:14px';b.onclick=()=>window.__visualFixtureCallback({credential:'VISUAL_TEST_ONLY'});el.replaceChildren(b);}
  }}};
},{id});
await page.route('**/v1/**',async route=>{
  const p=new URL(route.request().url()).pathname;let data;
  if(p.endsWith('/configuration'))data={enabled:true,clientId:'visual-fixture'};
  else if(p.endsWith('/identity'))data={role:'Owner',identity:'visual-fixture',model:'OpenRouter · configured model'};
  else if(p.endsWith('/workspace'))data={result:workspace,governance:proof};
  else if(p.endsWith('/chat'))data={reply:'I reviewed the dashboard and prepared a change to place upcoming reservations ahead of the other dashboard cards.\n\nThe isolated workspace now contains the revision. Review the changes in the Workbench before approving the next iteration.\n\nThis is illustrative conversation content, not an actual AI run.',activity:[{name:'list_files',ok:true},{name:'read_file',ok:true},{name:'write_file',ok:true},{name:'run_command',ok:true}],usage:{prompt_tokens:1850,completion_tokens:420,cost:null},governance:proof};
  else if(p.endsWith('/action')){
    const body=route.request().postDataJSON();
    if(body.action==='git_status')data={result:{status:'## adaptai/00000000…\n M web/src/App.jsx',diff:'diff --git a/web/src/App.jsx b/web/src/App.jsx\n--- a/web/src/App.jsx\n+++ b/web/src/App.jsx\n@@ Dashboard (illustrative only) @@\n- <MembershipSummary />\n  <UpcomingReservations />\n+ <MembershipSummary />',staged:''},governance:proof};
    else if(body.action==='preview')data={result:{url:'https://visual-preview.example.test/'},governance:proof};
    else data={result:workspace,governance:proof};
  }else if(p.endsWith('/subscription'))data={active_subscription:null};
  else if(p.endsWith('/reservations'))data={reservations:[]};
  else if(p.endsWith('/fleet'))data={vehicles:[]};
  else if(p.includes('/members/'))data={member};
  else data={};
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
});
// Render the same actual built FreedomDRIVE app on a private test origin.
// No new dashboard markup or CSS: the inner preview uses the existing application.
await page.route('https://visual-preview.example.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.startsWith('/v1/'))return route.fallback();
  const root=resolve('dist');
  let file=resolve(root,'.'+path);
  if(file!==root&&!file.startsWith(root+sep))return route.abort();
  try{if(file===root)throw Error('index');await access(file);}catch{file=resolve(root,'index.html');}
  return route.fulfill({status:200,path:file});
});
page.on('dialog',d=>d.accept());
await page.goto('http://localhost:4173/concierge');
await page.getByRole('button',{name:'Owner development',exact:true}).click();
await page.getByText('Verify owner identity',{exact:true}).waitFor();
await page.getByRole('button',{name:'Sign in with Google (visual test)'}).waitFor();
await page.screenshot({path:'../docs/marc-visual-review/01-owner-verification.png',fullPage:true});
await page.getByRole('button',{name:'Sign in with Google (visual test)'}).click();
await page.getByRole('button',{name:'Start cloud workspace'}).click();
await page.getByText('running ·',{exact:false}).waitFor();
await page.getByRole('textbox',{name:'Development request'}).fill('Put upcoming reservations at the top of the member dashboard.');
await page.getByRole('button',{name:'Send request'}).click();
await page.getByText('I reviewed the dashboard',{exact:false}).waitFor();
await page.getByRole('button',{name:'Review actual Git changes'}).click();
await page.getByText('diff --git',{exact:false}).waitFor();
await page.screenshot({path:'../docs/marc-visual-review/02-owner-workbench.png',fullPage:true});
await page.getByRole('button',{name:'Live preview',exact:true}).click();
await page.getByRole('button',{name:'Open preview',exact:true}).click();
await page.frameLocator('iframe[title="Isolated FreedomDRIVE preview"]').getByText('Welcome, Mark',{exact:true}).waitFor();
await page.screenshot({path:'../docs/marc-visual-review/03-live-preview-layout.png',fullPage:true});
await page.getByRole('button',{name:'Governance',exact:true}).click();
await page.getByText('Journal chain verified',{exact:false}).waitFor();
await page.screenshot({path:'../docs/marc-visual-review/04-governance.png',fullPage:true});
await browser.close();
