# AgentGuard | Local edition

Run the gateway, dashboard and offline agent with Node.js 24.11 or newer in the Node 24 line. The basic local sandbox can start without dependencies. Install the dependencies below for the model and Supabase. All data is synthetic unless you enter it yourself. Use test information only.

## Local model and Supabase setup

On the original development machine, dependencies and weights have already been installed. For a fresh copy extract the ZIP, close the server and run **Setup AI.cmd** on Windows. Alternatively, in this directory run

```sh
npm ci --ignore-scripts
npm run setup
```

The installer downloads [Qwen3 0.6B Q8_0](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF) from the publisher and verifies the pinned checksum. The model file is 639 MB. Allow additional space for npm packages. No paid AI service is required. Use Node 24 on a platform with matching prebuilt node-llama-cpp binaries.

When the model is available, open Playground and ask **Read support tickets**, then click **Run read-only**. Qwen picks a tool, the gateway checks permission, and only an executed document or ticket read is passed to the model for a summary. Verify the summary against the displayed records. For other tools choose **Propose action**, inspect arguments, then use **Run action**. With no model file, the offline classifier is a limited fallback. To test model inference with isolated data, set AG_TEST_MODEL=1 in the environment before running npm test.

### Connecting Supabase

The development machine has an ignored .env.local populated using the original deployment's public client settings. That hostname did not resolve at verification time. For a fresh copy, copy config.example to .env.local and provide the active hosted project URL and publishable key. Never use the service role key. Run `node cloud-check.mjs` to check Auth and the workspace endpoint without downloading any workspace rows. Restart and choose **Sign in → Use Supabase account**. Local credentials stay separate. Signup may require email confirmation.

Cloud mode uses the first workspace membership, Auth, agents, policies, assignments and approval RPCs from the original migrations. Use a separate reviewer account for pending actions. Cloud memberships are administered in Supabase. Server sessions and cloud API keys are memory-only and expire on restart, sign-out or session expiry. Legacy policies are read-only. Disabled, conditional, ambiguous or unsupported grants are restricted. New policies use a gateway-specific JSON representation. Use one active policy per agent. Unassigned agents are blocked. Changing assignment uses separate remove and assign operations, so a failed assignment can leave access blocked.

The console reads the latest 100 cloud approvals and separately queries pending reviews. The gateway stops at 1,000 pending rows. Requests originating from other systems can be reviewed but do not trigger local execution. Workspace audit entries, sandbox contents and execution receipts are held in local SQLite. Cloud review and local persistence are separate operations. This is a single-server demonstration and requires live verification against the existing database before deployment. The Supabase tests mock Auth and REST responses. No data migration or cloud schema reset is performed.

## Launch

Extract the whole archive before starting. On Windows, double-click **Start AgentGuard.cmd**. Alternatively open a terminal in this folder and run

```sh
node server.mjs
```

Open [AgentGuard](http://127.0.0.1:4781). If a preview is already running, use it instead of starting another server. Stop a foreground server with Ctrl+C. The built-in SQLite module can print an experimental warning.

## Five-minute demonstration

1. Click **Try live demo**. Each click creates an isolated two-hour workspace with seven sample requests generated through the real engine. The demo allows one user to review their own requests. It uses temporary sessions and will not migrate into a registered account.
2. Under **Playground**, select Finance Copilot. Choose **Run read-only** for automatic reads, or preview before submitting. Ask the offline assistant to **Read support tickets**. Click **Propose action**, inspect the selected tool, then **Run action**. See three tickets returned from the workspace.
3. Open **Manual tool request**, select **customers.export** and run again. The gateway blocks the export. Inspect the matched policy and check that no output was produced.
4. Ask **Pay 25000 to Demo Vendor**. Verify the amount before running. The finance policy holds it above ₹10,000. Preview only evaluates rules. Run creates a request.
5. Under **Approvals** find the new request by time or use **View request** in Playground. Choose Approve and execute, enter a reason and confirm. The ledger under Sandbox tools now has one new entry with the matching ID. No funds move.
6. Filter **Audit log** by approved, search for payments.create and export CSV. Inspect the original request. Suspend the agent, try another read and verify a denial.
7. Edit a policy and assign it under Agents. Publishing a change or suspending the agent cancels affected pending reviews.

## Working as a team

Create an account with an email identifier, workspace name and password of at least ten characters. Email ownership is not verified. Each account belongs to one workspace. The owner can generate a single-use, 24-hour invitation under Team. Register a different email in a second browser profile with that code. An operator submits actions, a reviewer decides, and a viewer can inspect the whole workspace including sandbox outputs. Owners administer and review. A registered user cannot approve their own request. Removing a member moves them into a new empty personal workspace. Rotate any key they may know.

## Connect the included agent

Under Agents, issue a key for Finance Copilot. Keep it private. Set AGENTGUARD_KEY in a trusted terminal session. Use AGENTGUARD_URL if the server is not on the default port. Run these commands inside this directory.

```sh
node agent.mjs "Read support tickets"
node agent.mjs "Pay 25000 to Demo Vendor"
node agent.mjs result REQUEST_ID
```

The command-line demo executes the agent proposal in the sandbox. The web playground lets you edit it first. An owner can review an API agent's pending requests. The SDK in sdk.mjs also accepts an explicit retry key in execute(input, key). Retain the same key and action on network retries. Use [the developer guide](http://127.0.0.1:4781/docs) for HTTP examples. Keep credentials out of browser code and source control.

## Implementation and test scope

- server.mjs serves static files and JSON endpoints with Node's built-in HTTP module. SQLite stores accounts, scrypt password verifiers, session and agent key hashes, invitations and workspace snapshots. Local changes run inside synchronous transactions. Restarting preserves registered workspaces.
- engine.mjs applies a closed tool list, configured rules, target checks and payment limits. The authenticated identity selects the agent for SDK calls. Human review is bound to stored inputs and the policy version. Expiration is evaluated on access. Reviews cannot execute twice. Only local simulated tools are exposed. There is no interception of calls made independently of this gateway.
- web/planner.js is a small multinomial naive Bayes classifier using five hand-authored example vocabularies and simple argument extraction. It can misunderstand requests. Always inspect the proposal. Optionally set OLLAMA_MODEL to an installed model name and restart to use an Ollama chat endpoint for web proposals. OLLAMA_URL defaults to http://127.0.0.1:11434. Only configure trusted servers. The prompt is sent to that endpoint. The gateway still validates the action.
- The dashboard polls every four seconds, deferring updates during active edits. The activity feed is a local history, not tamper-proof storage. Policy updates retain version numbers and decision reasons, not every historical rule document.
- Run `npm test`. Tests use a separate in-memory database and random port. The seven fixtures repeated 50 times measure only the in-process evaluator. The additional 350 amounts test the payment boundary. Neither represents a production accuracy study. For a report, record the machine, Node version, repeat counts and failure cases. Use a separate held-out prompt dataset for model evaluation.
- The runtime uses node-llama-cpp and the Supabase JavaScript client. Local Inter and Lucide asset licenses are in web/.

## Limits and deployment

Designed for a single trusted machine and small classroom workloads. Keep the server on loopback. Default PORT is 4781 and the database is guard.sqlite beside the server. AG_DB can specify a persistent writable file path. Do not publish the database, WAL or shared-memory files. Back up with the server stopped. Workspace snapshots are limited to 16 million JSON characters and loaded in memory. Audit records and sandbox payloads are stored locally without field-level encryption. Never enter real customer details, passwords in prompts, or financial data.

For a hosted release, use a persistent Node service and storage, HTTPS, a trusted origin (PUBLIC_ORIGIN), secure cookies (SECURE_COOKIE=1), verified identity, robust quotas, independent audit storage, redaction, data retention and security review. This service cannot run as a static Vercel site. It does not send real email, transfer money or read files from your computer. The outbox, ledger, documents and tickets are workspace fixtures. No external provider credentials are bundled.

The original landing page uses external video, pixel font and icon assets. An internet connection is needed for their exact appearance. Landing-page metrics and diagrams are illustrative. Use the console for workspace results.



## Checking data sources

Open Data & permissions from the sidebar or choose your workspace name. Check Supabase tests the configured Auth endpoint separately from the local session. A successful Auth check does not prove access to the database. Local and demo users stay in SQLite. To work with cloud data, select Use Supabase account at sign-in. The overview period applies to the request totals and recent requests. The review queue always shows all current pending requests.
