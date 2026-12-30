# EDMO 360 Campaign Planner — Connected University

> ## How I Built This With AI
>
> I treated AI coding tools as a **force multiplier**, not a substitute for engineering judgment. I led the architecture, product requirements, security boundaries, and code review end to end, using AI to accelerate repetitive implementation while personally verifying and owning every critical decision.
>
> - **What I directed & owned:**
>   - **Architecture & contracts:** Translated the assignment brief into a strict workflow state machine (`brief → plan_review → draft_review → ready_to_launch → launched`), a clean domain model ([`src/lib/types.ts`](src/lib/types.ts)), and a single `TextGenerator` interface decoupling offline templates from optional LLM providers.
>   - **Server-side enforcement (defense in depth):** Decided that no rule may live only in the UI. Every RBAC check (`403` for Admissions advisors), Step 4 compliance rule (`422` for channel limits, admission/outcome promises, and missing email-consent fields), and launch gate (`409` until every asset passes and is approved) is enforced inside Next.js API Route Handlers—and editing or regenerating an asset automatically invalidates its prior approval.
>   - **Production hardening & persistence:** Added signed HTTP-only JWT sessions with optional OIDC SSO, login rate limiting, Drizzle ORM + PostgreSQL persistence with row-level locking (`FOR UPDATE`) and a safe local JSON fallback, and human-in-the-loop confirmation before the Agent Runner can launch.
>   - **Verification & review readiness:** Audited generated code line by line, caught and fixed bugs (such as missing login CSS classes, edge-case compliance rules, and budget rebalancing), verified zero leaked keys or non-`example.edu` emails, and validated everything with `npm run typecheck`, **37 passing Vitest tests**, and a clean `npm run build`.
> - **Where I used AI:**
>   - Rapidly scaffolding Next.js App Router boilerplate, TypeScript DTOs, Zod validation schemas, and Vanilla CSS styling tokens.
>   - Drafting initial implementations of the offline `TemplateTextGenerator`, channel-realistic ad previews, autonomous campaign agent (`src/lib/campaign-agent.ts`), and baseline test cases—which I then refined and tightened against edge cases.
>   - Accelerating documentation and architecture diagrams so I could spend more time on product depth, UX polish, and correctness.
>
> Every module, gate, API route, and test in this repository is something I have reviewed and can walk through and defend live in the review call.

An agentic admissions campaign planner for **Connected University** (`connected.example.edu`). Marketing users turn an event brief into approved, compliance-checked, ready-to-launch multi-channel campaigns — with **server-enforced** gates, RBAC, audit logging, an offline-first text generation interface, and an optional plain-language Agent Chat panel.

Built for the **SDE Intern Assignment: EDMO 360 Campaign Planner**.

---

## Setup (4 Commands)

```bash
git clone https://github.com/AtikshSingh007/edmo-360-campaign-planner.git
cd edmo-360-campaign-planner
npm install
npm run dev
```

Open `http://localhost:3000`. By default (when `DATABASE_URL` is not set), the app falls back to a local JSON store (`.data/edmo-store.json`) and an offline `TemplateTextGenerator`.

### Database & Auth Configuration
Copy `.env.example` to `.env.local` and configure:
- **`DATABASE_URL`**: Postgres connection string (Neon or Supabase). Run `npm run migrate` to apply the Drizzle migrations in `drizzle/`. Leave empty for local JSON fallback.
- **`SESSION_SECRET`**: Secret key used to sign HTTP-only JWT session cookies.
- **Demo login (local dev only)**: Set `ALLOW_DEMO_LOGIN=true` along with bcrypt hashes in `DEMO_MARKETING_PASSWORD_HASH` and `DEMO_ADMISSIONS_PASSWORD_HASH`.
- **OIDC SSO (production)**: Set `OIDC_ISSUER`, `OIDC_CLIENT_ID`, and `OIDC_CLIENT_SECRET`.

### Optional LLM Provider
In `.env.local`, optionally set:
```bash
TEXT_GENERATOR_PROVIDER=llm
LLM_API_KEY=your-key-here
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```
Never commit `.env.local`, real passwords, connection strings, or API keys.

### Run Tests & Build
```bash
npm run typecheck
npm test
npm run build
```

---

## Features Implemented

1. **Event Brief** — Form for event type, academic program, title, date/time, target audience, registration goal, and paid media budget (with a sample brief loader).
2. **Channel Recommendations** — Generates **6 options** (`Google Search`, `LinkedIn`, `Meta`, `Retargeting`, `Email Nurture`, `Organic Social`) with target audience, rationale, editable budget, benchmark cost per registration (CPR), and estimated registrations (`round(budget ÷ CPR)`). Displays live totals vs. registration goal and paid budget cap.
3. **Draft Assets** — Generates channel-specific ad copy, one landing page, and one registration form behind a unified `TextGenerator` interface (`TemplateTextGenerator` + optional `LLMTextGenerator`). Every asset supports **edit**, **regenerate**, and **approve**.
4. **Compliance Checks (Server & UI)** — Blocks approval (`HTTP 422`) when:
   - Copy exceeds the channel limit (e.g., Google Search headline **30 chars**, description **90 chars**).
   - Text promises admission or outcomes (e.g., *"guaranteed admission"*, *"will get accepted"*, *"100% job placement"*, *"guaranteed salary"*).
   - The registration form lacks an **email-consent** checkbox field.
5. **Gated Launch Confirmation** — Server blocks launch (`HTTP 409`) until **every** asset passes checks and is approved, plus explicit confirmation checkbox. Simulated launch publishes tracking URLs (`events.connected.example.edu/...`) and lists everything that went live.
6. **Roles & Audit Log** —
   - **Marketing** (`maya.chen@connected.example.edu`): full access.
   - **Admissions Advisor** (`david.ortiz@connected.example.edu`): blocked in both the UI and **every** planner/audit API route (`HTTP 403 Forbidden`), with blocked attempts recorded in the audit log.
   - Audit drawer records every brief save, plan update/approval, draft edit/regeneration/approval, launch, reset, and denied access with user, role, email, timestamp, and details.
7. **Stretch — Agent Chat Panel** — Slide-over chat parses plain-language commands such as `"Plan a webinar for the Online MBA on Jan 14 with $4,000"` and requires a **Confirm & Execute** click before modifying state, approving, or launching.

---

## Architecture Sketch

```mermaid
flowchart LR
  UI["Next.js React UI<br/>(Brief / Plan / Drafts / Launch / Chat / Audit)"]
  API["Next.js Route Handlers<br/>(/api/session, /api/campaign/*, /api/audit)"]
  RBAC["Server RBAC Middleware<br/>(requireMarketingAccess -> 403)"]
  RULES["Domain Services<br/>(compliance.ts, recommendations.ts)"]
  GEN["TextGenerator Interface"]
  TPL["TemplateTextGenerator<br/>(Offline Default)"]
  LLM["LLMTextGenerator<br/>(Optional Env Key)"]
  STORE["Atomic JSON File Store<br/>(.data/edmo-store.json | /tmp on Vercel)"]

  UI --> API
  API --> RBAC
  RBAC --> RULES
  API --> GEN
  GEN --> TPL
  GEN --> LLM
  API --> STORE
```

### API Surface
| Method | Route | Purpose & Server Enforcement |
| --- | --- | --- |
| `GET/POST` | `/api/session` | Reads or switches demo role (`marketing` / `admissions`), sets HTTP-only cookie |
| `GET` | `/api/campaign` | Returns campaign state, calculated totals, and audit log (`403` for admissions) |
| `POST` | `/api/campaign/brief` | Validates brief with Zod, generates 6 channel recommendations |
| `PATCH` | `/api/campaign/plan` | Saves channel toggles & editable budgets, recomputes est. registrations |
| `POST` | `/api/campaign/plan/approve` | Requires ≥1 selected channel, generates all draft assets via `TextGenerator` |
| `PATCH` | `/api/campaign/assets/[id]` | Saves edit, resets approval status to `draft`, re-runs compliance checks |
| `POST` | `/api/campaign/assets/[id]/regenerate` | Regenerates asset variant via `TextGenerator`, resets approval |
| `POST` | `/api/campaign/assets/[id]/approve` | **Step 4 Gate:** Re-runs checks; returns `422` if any check fails |
| `POST` | `/api/campaign/launch` | **Launch Gate:** Requires confirmation + 100% approved & passing assets (`409` otherwise) |
| `POST` | `/api/campaign/reset` | Resets campaign workspace while preserving audit log history |
| `GET` | `/api/audit` | Returns audit log (`403` for admissions) |

---

## Data Model

Defined in [`src/lib/types.ts`](src/lib/types.ts):

- **`CampaignState`**: `id`, `status` (`brief | plan_review | draft_review | ready_to_launch | launched`), `brief`, `recommendations[]`, `planApprovedAt`, `planApprovedBy`, `assets[]`, `launch`, `generatorProvider`, `updatedAt`.
- **`EventBrief`**: `eventType`, `program`, `title`, `dateTime`, `audience`, `registrationGoal`, `paidBudget`.
- **`CampaignOption`**: `id`, `channelId`, `channelName`, `category` (`paid | owned`), `audience`, `reason`, `budget`, `costPerRegistration`, `estimatedRegistrations`, `selected`.
- **`CampaignAsset`** (discriminated union):
  - `AdCopyAsset` (`headline`, `description`, `cta`, `displayUrl`, `headlineLimit`, `descriptionLimit`)
  - `LandingPageAsset` (`headline`, `subheadline`, `body`, `highlights[]`, `ctaText`, `contactEmail`)
  - `RegistrationFormAsset` (`title`, `description`, `submitLabel`, `fields[]`)
  - Shared fields: `id`, `label`, `status` (`draft | approved`), `version`, `providerUsed`, `checks` (`passed`, `issues[]`).
- **`LaunchRecord`**: `referenceId`, `launchedAt`, `launchedBy`, `totalBudget`, `totalEstimatedRegistrations`, `landingPageUrl`, `formUrl`, `channels[]`.
- **`AuditLogEntry`**: `id`, `timestamp`, `userId`, `userName`, `userEmail`, `role`, `action`, `target`, `details`.

---

## Key Decisions

1. **Server-side enforcement over UI-only checks**: Every role restriction (`403`), compliance rule (`422`), and launch gate (`409`) runs inside the Route Handlers, so bypassing the browser UI cannot approve non-compliant copy or launch unapproved campaigns.
2. **Editing invalidates approval**: Any edit or regeneration automatically resets `status` back to `draft` and clears `launch`, preventing unreviewed changes from slipping through.
3. **One `TextGenerator` interface, two providers**: `TemplateTextGenerator` works 100% offline with deterministic, compliant variants; `LLMTextGenerator` uses any OpenAI-compatible endpoint via `LLM_API_KEY` and safely falls back to templates if unconfigured or unavailable.
4. **Postgres persistence with Drizzle ORM**: Uses PostgreSQL (`campaigns`, `assets`, `audit_log` tables) with transactional row locking (`FOR UPDATE`) and a `version` column when `DATABASE_URL` is configured, falling back to an atomic local JSON file store when `DATABASE_URL` is unset.
5. **Vanilla CSS design system**: Clean editorial academic palette (ivory `#F7F6F2`, university navy `#122B46`, emerald `#156E52`, hairline borders) with zero extra CSS build dependencies.

---

## What I Would Build Next

- **Live preview & A/B variants**: Generate multiple ad variants per channel and allow side-by-side comparison before approving.
- **LLM-assisted compliance review**: Combine deterministic regex/length rules with a secondary semantic compliance check for subtle outcome claims.
- **Ad platform integrations**: Replace simulated launch with real connectors for Google Ads, Meta Marketing API, LinkedIn Campaign Manager, and CRM webhooks.

---

## Deployment (100% Free — App + Agent)

This project AND the autonomous Campaign Runner Agent (`POST /api/agent/run` + `POST /api/agent/parse`) run inside Next.js API routes, so you can deploy **both the UI and the agent for free** on **Vercel Hobby**.

1. Import the GitHub repository in [vercel.com/new](https://vercel.com/new).
2. Add your **Environment Variables** in Vercel **Settings → Environment Variables**:
   - `DATABASE_URL`: Your Neon or Supabase PostgreSQL connection string (after running `npm run migrate`).
   - `SESSION_SECRET`: A strong random secret for signing session cookies.
   - `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`: Your university OIDC provider credentials.
3. Click **Deploy** — the offline template generator & campaign runner agent work out of the box at $0.
4. *(Optional — Free Live LLM Power)* Add any OpenAI-compatible free tier key in Vercel **Settings → Environment Variables**:
   - **Groq (Free Tier):**
     - `TEXT_GENERATOR_PROVIDER=llm`
     - `LLM_BASE_URL=https://api.groq.com/openai/v1`
     - `LLM_MODEL=llama-3.3-70b-versatile`
     - `LLM_API_KEY=<your-groq-key>`
   - **Google AI Studio / Gemini (Free Tier, OpenAI-compatible):**
     - `TEXT_GENERATOR_PROVIDER=llm`
     - `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`
     - `LLM_MODEL=gemini-2.0-flash`
     - `LLM_API_KEY=<your-gemini-key>`
   - **OpenRouter (Free Models):**
     - `TEXT_GENERATOR_PROVIDER=llm`
     - `LLM_BASE_URL=https://openrouter.ai/api/v1`
     - `LLM_MODEL=meta-llama/llama-3.3-70b-instruct:free`
     - `LLM_API_KEY=<your-openrouter-key>`

> Never commit `.env.local` or real API keys to GitHub.

