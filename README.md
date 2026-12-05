# Vercel AI SDK Research Agent

A multi-step **Research & Structured Output Agent** built with **Next.js (`16.5.0`)**, **Vercel AI SDK v7 (`ai@7.1.1`)**, **`@ai-sdk/react`**, **Vercel AI Gateway**, **`@vercel/functions`** (`metric()`), and **`@vercel/config`** (`vercel.ts`).

## Key Features

- **AI SDK v7 `ToolLoopAgent` (`src/lib/agent/research-agent.ts`):**
  - Routes across verified AI Gateway `provider/model` slugs (`google/gemini-3.8-flash`, `google/gemini-2.5-flash`, `google/gemini-3.5-flash-lite`, `anthropic/claude-sonnet-5.5`, `openai/gpt-4.1-mini`, `openai/gpt-4.1`) via `callOptionsSchema` and `prepareCall`.
  - Streams tool traces, model reasoning, sources, and message metadata (`createdAt`, `model`, `totalTokens`, `finishReason`) through `createAgentUIStreamResponse`.
- **5 Built-In Server Tools (`src/lib/agent/tools.ts`):**
  - `searchWikipedia`: Live encyclopedic lookup via Wikipedia Search & REST Summary APIs.
  - `searchWebTopics`: Live DuckDuckGo Instant Answer + Hacker News Algolia queries.
  - `fetchWebPage`: SSRF-hardened HTTP(S) reader extracting titles, descriptions, headings, and clean excerpts.
  - `calculateMetrics`: Safe recursive-descent math & numeric series statistics parser (zero `eval`).
  - `publishResearchBrief`: Emits a rich, exportable **Research Brief** card inline.
- **Structured Output Endpoint (`src/app/api/brief/route.ts`):**
  - Uses `generateText` + `Output.object({ schema: researchBriefSchema })` to synthesize transcripts into validated JSON and Markdown briefs.
- **Vercel Custom Metrics (`@vercel/functions`):**
  - Emits low-cardinality `metric()` telemetry (`research.agent.step_tokens`, `research.agent.tool_calls`, `research.agent.completed`, `research.agent.total_tokens`, `research.chat.requests`, `research.chat.duration_ms`, `research.brief.generated`, `research.brief.duration_ms`, `research.gateway.auth_missing`).

## Local Setup

1. Configure Vercel AI Gateway credentials (either API key or Vercel OIDC):
   - Option A: Copy `.env.example` to `.env.local` and set `AI_GATEWAY_API_KEY`.
   - Option B: Link your project and pull OIDC environment credentials:
     ```bash
     vercel link
     vercel env pull .env.local
     ```
2. Run typechecking, unit tests, lint, and production build:
   ```bash
   npm run typecheck
   npm test
   npm run lint
   npm run build
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
   Then open `http://localhost:3000`.
