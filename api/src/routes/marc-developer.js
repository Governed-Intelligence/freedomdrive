import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { logger } from '../logger.js';
import { readConfig, verifyOwner, isSessionId } from '../services/marc-governance.js';
import { createWorkspaceAgent } from '../services/marc-workspace.js';

export const marcDeveloperRouter = Router();
const cfg=readConfig();
const limit=rateLimit({windowMs:60000,max:18,standardHeaders:true,legacyHeaders:false});
const busy=new Set();
marcDeveloperRouter.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
marcDeveloperRouter.get('/configuration',(_req,res)=>res.json({enabled:cfg.enabled,clientId:cfg.enabled?cfg.clientId:null}));
marcDeveloperRouter.use(limit,async(req,res,next)=>{
  if(!cfg.enabled)return res.status(503).json({message:'Owner development is not configured on this deployment.'});
  const token=req.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  try{req.owner=await verifyOwner(token,cfg);}catch{return res.status(403).json({message:'Verified owner sign-in is required.'});}
  next();
});
marcDeveloperRouter.get('/identity',(req,res)=>res.json({role:req.owner.role,identity:req.owner.id,model:cfg.model}));
const agent=(req,id)=>createWorkspaceAgent({cfg,principal:req.owner,sessionId:id,audit:event=>logger.info(event,'MARC governed event')});
marcDeveloperRouter.post('/workspace',async(req,res)=>{
  if(req.body?.confirm!==true)return res.status(400).json({message:'Confirm cloud provisioning before starting a workspace.'});
  try{res.json(await agent(req,randomUUID()).execute('provision'));}
  catch{res.status(502).json({message:'Cloud provisioning failed. Check the control plane and E2B console.'});}
});
const history=z.array(z.object({role:z.enum(['assistant','user']),content:z.string().min(1).max(10000)}).strict()).min(1).max(20);
marcDeveloperRouter.post('/workspace/:id/chat',async(req,res)=>{
  const id=req.params.id;
  if(!isSessionId(id))return res.status(400).json({message:'Invalid workspace.'});
  const parsed=history.safeParse(req.body?.messages);
  if(!parsed.success||parsed.data.at(-1).role!=='user')return res.status(400).json({message:'Invalid conversation.'});
  if(busy.has(id))return res.status(409).json({message:'A development run is still processing.'});
  busy.add(id);
  try{res.json(await agent(req,id).chat(parsed.data));}
  catch{res.status(502).json({message:'The governed run did not complete. Check workspace status and review changes before continuing.'});}
  finally{busy.delete(id);}
});
const actions=z.object({action:z.enum(['status','pause','resume','terminate','git_status','preview']),port:z.union([z.literal(5173),z.literal(4173)]).optional(),confirm:z.boolean().optional()}).strict();
marcDeveloperRouter.post('/workspace/:id/action',async(req,res)=>{
  const id=req.params.id, parsed=actions.safeParse(req.body);
  if(!isSessionId(id)||!parsed.success)return res.status(400).json({message:'Invalid workspace action.'});
  const {action,port,confirm}=parsed.data;
  if(action==='terminate'&&confirm!==true)return res.status(400).json({message:'Confirm termination.'});
  if(action==='preview'&&!port)return res.status(400).json({message:'Select the running development server port.'});
  if(busy.has(id)&&action!=='status')return res.status(409).json({message:'Wait for the current run to finish.'});
  try{
    const result=await agent(req,id).execute(action,action==='preview'?{port}:{});
    if(action==='preview'){
      const url=new URL(result.result.url);
      const domain=process.env.MARC_PREVIEW_DOMAIN||'';
      if(!domain||url.protocol!=='https:'||url.username||url.password||!url.hostname.endsWith('.'+domain))throw Error('Preview origin not approved');
    }
    res.json(result);
  }catch{res.status(502).json({message:'Workspace action failed. Check the cloud gateway, current workspace state and preview setup.'});}
});
