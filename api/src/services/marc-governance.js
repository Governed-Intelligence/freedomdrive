import { randomUUID, createPublicKey } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { IdentityRuntime, UDMRuntime, IOSRuntime, MemoryJournal, Signer } from 'igl';
import { govern } from 'igl/mcp';

export const REPOSITORY = 'https://github.com/governed-intelligence/freedomdrive.git';
const OWNER_TOOLS = Object.freeze(['provision', 'status', 'resume', 'pause', 'terminate', 'preview',
  'inference', 'list_files', 'read_file', 'write_file', 'create_file', 'git_status', 'run_command', 'poll_command', 'stop_command']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isSessionId = id => typeof id === 'string' && uuid.test(id);

let cachedKeys = null;
async function googleKeys() {
  if (cachedKeys && cachedKeys.expires > Date.now()) return cachedKeys.keys;
  const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
    signal: AbortSignal.timeout(8000), redirect: 'error',
  });
  if (!response.ok) throw Error('Identity verification unavailable');
  const { keys } = await response.json();
  cachedKeys = { keys, expires: Date.now() + 300000 };
  return keys;
}
export async function verifyOwner(token, { clientId, ownerSubject, getKeys = googleKeys }) {
  if (!clientId || !ownerSubject || typeof token !== 'string' || token.length > 10000) throw Error('Owner verification required');
  const decoded = jwt.decode(token, { complete: true });
  if (decoded?.header?.alg !== 'RS256' || typeof decoded.header.kid !== 'string') throw Error('Invalid identity credential');
  const keys = await getKeys();
  const jwk = keys.find(k => k.kid === decoded.header.kid && k.kty === 'RSA' && (!k.use || k.use === 'sig'));
  if (!jwk) throw Error('Identity signing key unavailable; sign in again');
  const claims = jwt.verify(token, createPublicKey({ key: jwk, format: 'jwk' }), {
    algorithms: ['RS256'], issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId, maxAge: '1h', clockTolerance: 5,
  });
  if (claims.sub !== ownerSubject || !claims.exp || (claims.azp && claims.azp !== clientId)) throw Error('Owner access denied');
  return Object.freeze({ id: 'google:' + claims.sub, role: 'Owner' });
}

// The policy is built from the independently verified principal, never a browser role,
// model argument, member selector, source file or a conversational claim.
export function createGovernedRun({ principal, signer, sessionId, forward, audit = () => {} }) {
  if (!principal || principal.role !== 'Owner' || !/^google:[0-9]+$/.test(principal.id) ||
      !isSessionId(sessionId) || !signer) throw Error('Verified owner and scoped workspace required');
  const journal = new MemoryJournal();
  const ios = new IOSRuntime({ journal });
  const identity = new IdentityRuntime({ actors: { [principal.id]: { roles: ['Owner'], defaultRole: 'Owner' } } });
  const udm = new UDMRuntime({ boundaries: {
    Application: { values: ['FreedomDRIVE'] },
    Environment: { values: ['isolated-development'] },
    Repository: { values: [REPOSITORY] },
    Workspace: { values: [sessionId] },
    Action: { values: OWNER_TOOLS },
  } });
  const receipts = [];
  const client = govern({ async callTool(call) {
    // This admission event is emitted before forwarding (including to the model).
    audit({ event: 'igl_admitted', actor: principal.id, workspace: sessionId, action: call.name });
    return { value: await forward(call.name, call.arguments) };
  } }, {
    identity, udm, ios, signer, actor: [principal.id, 'Owner'],
    allow: name => OWNER_TOOLS.includes(name),
    boundaryOf: (name, args) => [
      { key: 'Application', value: 'FreedomDRIVE' },
      { key: 'Environment', value: args.environment || 'isolated-development' },
      { key: 'Repository', value: args.repository || REPOSITORY },
      { key: 'Workspace', value: args.workspace || sessionId },
      { key: 'Action', value: name },
    ],
    intentOf: name => 'MARC_' + name,
    traceId: () => 'TRC-MARC-' + randomUUID(),
  });
  return {
    async invoke(name, args = {}) {
      try {
        const result = await client.callTool({ name, arguments: args });
        const proof = result._meta.igl;
        receipts.push({ action: name, ...proof });
        audit({ event: 'igl_receipt', workspace: sessionId, actor: principal.id, action: name, ...proof });
        return result.value;
      } catch (error) {
        audit({ event: 'igl_refused_or_failed', actor: principal.id, workspace: sessionId,
          action: name, code: error.code || 'execution_failed', ...(error.igl || {}) });
        throw error;
      }
    },
    proof() { return { receipts: [...receipts], journal: journal.verify() }; },
  };
}

export function createGateway({ url, token, fetcher = fetch }) {
  const endpoint = new URL(url);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
      endpoint.pathname !== '/' || endpoint.search || endpoint.hash || token.length < 32) throw Error('Invalid cloud gateway configuration');
  async function request(path, body) {
    const response = await fetcher(new URL(path, endpoint), {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), signal: AbortSignal.timeout(240000), redirect: 'error',
    });
    if (!response.ok) throw Error('Cloud workspace request failed (' + response.status + ')');
    return response.json();
  }
  const action = async (id, body) => {
    if (!isSessionId(id)) throw Error('Invalid workspace');
    const r = await request('/v1/sessions/' + id + '/actions', body);
    return r.data;
  };
  return {
    async provision(id) {
      const s = await request('/v1/sessions', { id, repo: REPOSITORY, base: 'main' });
      if (s?.repo !== REPOSITORY || s?.id !== id) throw Error('Unexpected workspace');
      return s;
    },
    async action(id, body) {
      const s = await action(id, { action: 'status' });
      if (s?.repo !== REPOSITORY || s?.id !== id || s?.branch !== 'adaptai/' + id) throw Error('Workspace outside FreedomDRIVE');
      return body.action === 'status' ? s : action(id, body);
    },
  };
}

export function readConfig(env = process.env) {
  const clientId = env.MARC_GOOGLE_CLIENT_ID || '';
  const ownerSubject = env.MARC_OWNER_GOOGLE_SUB || '';
  const gatewayUrl = env.MARC_CLOUD_GATEWAY_URL || '';
  const gatewayToken = env.MARC_CLOUD_GATEWAY_TOKEN || '';
  const openRouterKey = env.MARC_OPENROUTER_KEY || '';
  const model = env.MARC_OPENROUTER_MODEL || '';
  const signingKey = env.MARC_IGL_SIGNING_KEY || '';
  let signer = null;
  try { if (signingKey) signer = Signer.fromPem('freedomdrive-marc', signingKey.replace(/\\n/g, '\n')); } catch {}
  let gateway = null;
  try { if (gatewayUrl && gatewayToken) gateway = createGateway({ url: gatewayUrl, token: gatewayToken }); } catch {}
  const enabled = Boolean(clientId && /^[0-9]+$/.test(ownerSubject) && gateway && openRouterKey && model && signer);
  return { enabled, clientId, ownerSubject, gateway, openRouterKey, model, signer };
}
