# MARC — IGL-governed development pilot

This is an isolated owner-development extension of the existing FreedomDRIVE MARC concierge, not a second product. Member concierge behavior is unchanged. Do not merge or enable this in a live environment until staging acceptance succeeds.

## What actually runs

- Owner mode requires a Google OpenID Connect ID token signed by Google, checked for issuer, audience, expiration and the exact registered subject before any privileged route. Existing member-ID-based demo tokens never unlock development. Configure the actual owner's subject through a trusted administrator; never infer it from their name or a member selection.
- The service invokes the actual IGL 1.7 runtime from the pinned GitHub commit, installed as an external dependency; no IGL source is copied into this repository. The runtime binds the independently verified principal, Owner role, application, isolated-development environment, repository, workspace and action. IGL admits each model inference and permitted tool call before forwarding it. Signed trace receipts and journal verification are returned and written as structured service audit logs. Only argument digests enter IGL traces. Receipts are service attestations, not human signatures.
- OpenRouter is called server-side with a configured tool-capable model. The model is given only workspace tools, never a gateway, model or production secret. Each request has a six-inference/16-tool cap and a fixed repository. Source files and shell output may be sent to the configured model provider; use a provider approved for the code.
- The dedicated AdaptAI gateway provisions and operates a real E2B session. The owner explicitly authorizes provisioning. All edits are made to an isolated clone on its own branch. The gateway controls file operations and Linux command jobs. Commands are unrestricted *inside that sandbox*; do not provide any production credentials, write-enabled GitHub credentials or network path to internal systems. Shell commands and model outputs are not themselves a security boundary.
- Workbench presents real Git diff, private live app preview and IGL receipts. A separately issued ticket can be opened in a new tab when iframe cookies are restricted.

## Configuration (administrator only)

Set these server-side using Secret Manager or an equivalent secret store. Do not put credentials in Vite variables, source, chat, or sandbox.

| Variable | Required value |
| --- | --- |
| MARC_GOOGLE_CLIENT_ID | OAuth Web client ID registered to the FreedomDRIVE frontend origin |
| MARC_OWNER_GOOGLE_SUB | Verified immutable Google account subject of the authorized owner; do not use email or name |
| MARC_IGL_SIGNING_KEY | Dedicated Ed25519 PKCS#8 PEM, persistent across revisions; generate securely and protect the private key |
| MARC_OPENROUTER_KEY | Restricted OpenRouter API key |
| MARC_OPENROUTER_MODEL | Tool-capable OpenRouter model identifier |
| MARC_CLOUD_GATEWAY_URL | Dedicated AdaptAI HTTPS gateway origin (no path) |
| MARC_CLOUD_GATEWAY_TOKEN | Dedicated gateway token, at least 32 characters |
| MARC_PREVIEW_DOMAIN | Dedicated wildcard preview suffix matching the gateway; separate origin from application |

Google OAuth authorized JavaScript origin must match the frontend. Confirm the real owner's account subject through a trusted process. Configure browser CSP/COOP to support Google Identity Services as necessary. In production use HTTPS only.

Provision the existing AdaptAI cloud control plane as a *dedicated* single-tenant service, with persistent storage, allowlist only `Governed-Intelligence/freedomdrive`, the owner's E2B credentials, network egress restrictions, quotas, a Node-capable sandbox template, and private preview TLS/DNS. Do not reuse a gateway shared with unrelated customers. Set its `ADAPTAI_APP_ORIGIN` to the FreedomDRIVE frontend origin and `ADAPTAI_PREVIEW_DOMAIN` to the dedicated preview suffix. No E2B account is created by this code and no keys are provisioned automatically.

## Staging acceptance

1. Build/test the branch using the MARC IGL validation workflow. Configure the staging API, gateway, and Google OAuth only after approval.
2. Open MARC → Owner development. Verify an ordinary member JWT and a different Google account are denied. Sign in with the registered owner.
3. Start a workspace, confirm E2B reports an actual private sandbox, and ask MARC to review the source and make a small dashboard change.
4. Ask MARC to run the web build and start the Vite server. Review the actual changes, tool output and signed receipt. Run the preview with test data/fixture API, never production data. Vite host allowlist may need the private preview host. Use the separate tab link if third-party cookies fail.
5. Pause/resume, confirm files persist, review Git changes and terminate after exporting important work. Check E2B console for billing and lifecycle.

## Explicit limits / next release gates

This pilot does not use the hosted id-me.ai identity graph yet; it uses the real IGL runtime with an explicitly configured owner identity and local policy. Mapping authoritative identity graph grants, revocation and policy projection from id-me.ai is a follow-up after the platform contract and tenant are configured. Other roles remain on the existing concierge path. No per-token governed decoding is claimed.

No auto-push, PR publication, production deployment, migration or rollback tool is present. Add next with explicit, separately verified release approval, protected branch CI, staging checks, and rollback. The existing main deployment workflow is unchanged. The current audit journal is per run and in memory, with signed receipts logged; deploy a durable append-only journal and independently pinned public verification key before claiming cross-run tamper-evidence. The prototype preserves the last workspace ID within the tab session; chat history is not durably stored, and active jobs are bounded but can outlive the HTTP request. Reconcile via gateway/provider console after interruptions. The preview is a private proxy to sandbox code, not a copy of the production database. Verify all of these on an isolated staging environment before enabling.

The Docker build installs an external pinned Git commit after the existing locked npm install. Generate and review an updated dependency lock/SBOM for the IGL dependency before merging to production.
