import assert from 'node:assert/strict';
import test from 'node:test';
import { createAgentUIStream, type UIMessage } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { POST as briefPost } from '../src/app/api/brief/route';
import { POST as chatPost } from '../src/app/api/chat/route';
import { generateResearchBrief } from '../src/lib/agent/brief-generator';
import { createResearchAgent } from '../src/lib/agent/research-agent';
import { briefToMarkdown, type ResearchCallOptions } from '../src/lib/agent/schemas';
import {
  assertPublicHttpUrl,
  computeNumericStats,
  evaluateMathExpression,
  extractReadableHtml,
} from '../src/lib/agent/text-utils';

const MOCK_USAGE = {
  inputTokens: {
    total: 25,
    noCache: 25,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: {
    total: 15,
    text: 15,
    reasoning: undefined,
  },
};

test('assertPublicHttpUrl allows public URLs and blocks loopback/private/metadata URLs', () => {
  assert.equal(
    assertPublicHttpUrl('https://vercel.com/docs/ai-sdk').hostname,
    'vercel.com',
  );

  for (const blocked of [
    'http://localhost:3000',
    'http://127.0.0.1/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal',
    'http://192.168.1.1',
    'http://[::1]/secret',
    'ftp://example.com/file',
  ]) {
    assert.throws(() => assertPublicHttpUrl(blocked));
  }
});

test('extractReadableHtml strips script/style tags and decodes entities', () => {
  const html = `
    <html>
      <head>
        <title>Vercel &amp; AI SDK</title>
        <meta name="description" content="Build agents with &quot;tools&quot;." />
        <style>body { display: none; }</style>
      </head>
      <body>
        <script>console.log("secret_script_noise")</script>
        <h1>ToolLoopAgent Overview</h1>
        <p>Multi-step agent loops &amp; structured output work cleanly.</p>
      </body>
    </html>
  `;

  const extracted = extractReadableHtml(html);
  assert.equal(extracted.title, 'Vercel & AI SDK');
  assert.equal(extracted.description, 'Build agents with "tools".');
  assert.deepEqual(extracted.headings, ['ToolLoopAgent Overview']);
  assert.match(extracted.excerpt, /Multi-step agent loops & structured output/);
  assert.doesNotMatch(extracted.excerpt, /secret_script_noise/);
});

test('evaluateMathExpression and computeNumericStats compute exact metrics safely', () => {
  assert.equal(evaluateMathExpression('(42.5 + 57.5) * 2'), 200);
  assert.equal(evaluateMathExpression('pctChange(120, 180)'), 50);
  assert.equal(evaluateMathExpression('round(sqrt(2), 3)'), 1.414);
  assert.throws(() => evaluateMathExpression('10 / 0'));
  assert.throws(() => evaluateMathExpression('process.exit(1)'));

  const stats = computeNumericStats([42.5, 49.1, 56.8, 67.4]);
  assert.equal(stats.count, 4);
  assert.equal(stats.min, 42.5);
  assert.equal(stats.max, 67.4);
  assert.equal(stats.percentChangeFirstToLast, 58.59);
});

test('ToolLoopAgent executes multi-step calculateMetrics loop with MockLanguageModelV4', async () => {
  const mockModel = new MockLanguageModelV4({
    doGenerate: [
      {
        content: [
          {
            type: 'tool-call',
            toolCallId: 'calc-1',
            toolName: 'calculateMetrics',
            input: JSON.stringify({
              label: 'Quarterly Revenue Growth',
              series: [10, 15, 25],
            }),
          },
        ],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage: MOCK_USAGE,
        warnings: [],
      },
      {
        content: [
          {
            type: 'text',
            text: 'Total revenue increased by 150% from 10 to 25 across the 3 quarters.',
          },
        ],
        finishReason: { unified: 'stop', raw: undefined },
        usage: MOCK_USAGE,
        warnings: [],
      },
    ],
  });

  const agent = createResearchAgent(mockModel);
  const result = await agent.generate({
    prompt: 'Analyze [10, 15, 25]',
    options: {
      model: 'google/gemini-3.8-flash',
      depth: 'quick',
      citationStyle: 'concise',
    },
  });

  assert.equal(mockModel.doGenerateCalls.length, 2);
  assert.match(result.text, /150%/);
  assert.equal(result.steps[0]?.toolResults[0]?.toolName, 'calculateMetrics');
});

test('createAgentUIStream emits UI chunks cleanly with MockLanguageModelV4', async () => {
  const mockModel = new MockLanguageModelV4({
    doStream: async () => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'text-start', id: 'txt-1' });
          controller.enqueue({ type: 'text-delta', id: 'txt-1', delta: 'Verified synthesis.' });
          controller.enqueue({ type: 'text-end', id: 'txt-1' });
          controller.enqueue({
            type: 'finish',
            finishReason: { unified: 'stop', raw: undefined },
            usage: MOCK_USAGE,
          });
          controller.close();
        },
      }),
    }),
  });

  const agent = createResearchAgent(mockModel);
  const callOptions: ResearchCallOptions = {
    model: 'google/gemini-3.8-flash',
    depth: 'quick',
    citationStyle: 'concise',
  };
  const stream = await createAgentUIStream({
    agent,
    uiMessages: [
      {
        id: 'u-1',
        role: 'user',
        parts: [{ type: 'text', text: 'Summarize findings' }],
      },
    ],
    options: callOptions,
  });

  const chunks: Array<{ type: string }> = [];
  for await (const chunk of stream) {
    chunks.push(chunk as { type: string });
  }
  assert.ok(chunks.some((c) => c.type === 'text-delta'));
});

test('generateResearchBrief produces schema-validated Output.object brief and Markdown', async () => {
  const briefPayload = {
    title: 'WebAssembly WASI 0.2 Brief',
    executiveSummary: 'WASI 0.2 standardizes the Component Model for portable workloads.',
    overallConfidence: 'high',
    keyFindings: [
      {
        claim: 'WASI 0.2 uses WIT interface definitions.',
        evidence: 'Published specification on wasi.dev.',
        confidence: 'high',
      },
    ],
    openQuestions: ['Browser Component Model timeline'],
    recommendedNextSteps: ['Prototype component tooling in staging'],
    citations: [
      {
        title: 'WASI 0.2 Spec',
        url: 'https://wasi.dev/',
        relevance: 'Primary specification source',
      },
    ],
  };

  const mockModel = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text', text: JSON.stringify(briefPayload) }],
      finishReason: { unified: 'stop', raw: undefined },
      usage: MOCK_USAGE,
      warnings: [],
    }),
  });

  const sampleMessages: UIMessage[] = [
    { id: '1', role: 'user', parts: [{ type: 'text', text: 'Research WASI 0.2' }] },
    { id: '2', role: 'assistant', parts: [{ type: 'text', text: 'WASI 0.2 uses WIT.' }] },
  ];

  const synthesis = await generateResearchBrief({
    messages: sampleMessages,
    modelOverride: mockModel,
  });

  assert.equal(synthesis.brief.title, 'WebAssembly WASI 0.2 Brief');
  assert.match(briefToMarkdown(synthesis.brief), /## Executive Summary/);
});

test('API routes reject invalid payloads and fail clearly when AI Gateway auth is absent', async () => {
  const prevKey = process.env.AI_GATEWAY_API_KEY;
  const prevOidc = process.env.VERCEL_OIDC_TOKEN;
  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.VERCEL_OIDC_TOKEN;

  try {
    const badChat = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [] }),
      }),
    );
    assert.equal(badChat.status, 400);

    const unauthChat = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] }],
        }),
      }),
    );
    assert.equal(unauthChat.status, 401);
    const unauthBody = (await unauthChat.json()) as { code: string };
    assert.equal(unauthBody.code, 'missing_gateway_auth');

    const unauthBrief = await briefPost(
      new Request('http://localhost/api/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] }],
        }),
      }),
    );
    assert.equal(unauthBrief.status, 401);
  } finally {
    if (prevKey !== undefined) process.env.AI_GATEWAY_API_KEY = prevKey;
    if (prevOidc !== undefined) process.env.VERCEL_OIDC_TOKEN = prevOidc;
  }
});
