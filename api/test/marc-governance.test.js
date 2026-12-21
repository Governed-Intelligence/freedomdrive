import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Signer } from 'igl';
import { createGovernedRun, verifyOwner, createGateway, REPOSITORY, readConfig } from '../src/services/marc-governance.js';
import { createWorkspaceAgent } from '../src/services/marc-workspace.js';

const principal={id:'google:12345',role:'Owner'};
const signer=Signer.generate('test');
const sessionId=randomUUID();
test('missing configuration refuses privileged mode',()=>assert.equal(readConfig({}).enabled,false));
test('server verifies Google identity signature, issuer, audience and registered subject',async()=>{
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const key={...publicKey.export({format:'jwk'}),kid:'key',use:'sig'};
  const cfg={clientId:'client',ownerSubject:'12345',getKeys:async()=>[key]};
  const issue=(sub,aud='client',iss='https://accounts.google.com')=>jwt.sign({sub,aud,iss},privateKey,{algorithm:'RS256',keyid:'key',expiresIn:'5m'});
  assert.deepEqual(await verifyOwner(issue('12345'),cfg),principal);
  await assert.rejects(verifyOwner(issue('67890'),cfg));
  await assert.rejects(verifyOwner(issue('12345','wrong'),cfg));
  await assert.rejects(verifyOwner(issue('12345','client','other'),cfg));
  await assert.rejects(verifyOwner(jwt.sign({sub:'12345'},'secret'),cfg));
});
test('IGL denies production and unregistered tools before forwarding, and signs an admitted call',async()=>{
  const seen=[];
  const governed=createGovernedRun({principal,signer,sessionId,forward:async(name)=>{seen.push(name);return 'ok';}});
  await assert.rejects(governed.invoke('inference',{environment:'production'}),e=>e.code==='IGL_BOUNDARY_REJECTED');
  await assert.rejects(governed.invoke('run_command',{repository:'https://github.com/else/else.git'}),e=>e.code==='IGL_BOUNDARY_REJECTED');
  await assert.rejects(governed.invoke('deploy'),e=>e.code==='IGL_TOOL_REFUSED');
  assert.deepEqual(seen,[]);
  assert.equal(await governed.invoke('inference'), 'ok');
  assert.deepEqual(seen,['inference']);
  const proof=governed.proof();
  assert.equal(proof.journal.ok,true);
  assert.equal(proof.receipts.length,1);
  assert.ok(proof.receipts[0].receipt);
});
test('unverified user cannot construct a privileged run',()=>{
  assert.throws(()=>createGovernedRun({principal:{id:'google:12345',role:'Member'},signer,sessionId,forward:()=>{throw Error('must not run');}}));
});
test('gateway refuses a workspace belonging to another repository',async()=>{
  let requests=[];
  const gateway=createGateway({url:'https://gateway.example/',token:'x'.repeat(40),fetcher:async(url,opts)=>{
    requests.push(JSON.parse(opts.body));
    return {ok:true,json:async()=>({data:{id:sessionId,repo:'https://github.com/else/else.git',branch:'adaptai/'+sessionId}})};
  }});
  await assert.rejects(gateway.action(sessionId,{action:'run',command:'npm test'}));
  assert.deepEqual(requests,[{action:'status'}]);
});
test('owner agent makes real forward calls only through scoped gateway and IGL',async()=>{
  const events=[];let calls=0;
  const cfg={signer,model:'test-model',openRouterKey:'test-only',gateway:{action:async(id,body)=>{
    assert.equal(id,sessionId);events.push(body.action);
    if(body.action==='status')return {state:'running',repo:REPOSITORY};
    if(body.action==='file')return 'actual file';
  }}};
  const fetcher=async(url,opts)=>{
    assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');const input=JSON.parse(opts.body);
    assert.ok(input.tools.every(t=>t.function.name!=='deploy'));
    const message=calls++===0?{tool_calls:[{id:'1',type:'function',function:{name:'read_file',arguments:'{"path":"README.md"}'}}]}:{content:'Done'};
    return {ok:true,json:async()=>({choices:[{message}]})};
  };
  const a=createWorkspaceAgent({cfg,principal,sessionId,fetcher});
  const result=await a.chat([{role:'user',content:'Read README'}]);
  assert.deepEqual(events,['status','file']);
  assert.equal(result.reply,'Done');
  assert.equal(result.governance.receipts.length,4);
});
