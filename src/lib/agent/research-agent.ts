import {
  ToolLoopAgent,
  isStepCount,
  type InferAgentUIMessage,
  type LanguageModel,
} from 'ai';
import { metric } from '@vercel/functions';
import { resolveModelId } from './models';
import { callOptionsSchema, type ResearchMessageMetadata } from './schemas';
import { researchTools } from './tools';

const BASE_INSTRUCTIONS = `You are BenchmarkResearch, a rigorous research analyst built with the Vercel AI SDK.

Operating protocol:
1. Investigate questions using real tools before drawing conclusions:
   - Use searchWikipedia for foundational definitions, entities, and reference articles.
   - Use searchWebTopics for recent web topics, Hacker News engineering threads, and instant answers.
   - Use fetchWebPage to inspect primary documentation URLs returned by search results when deeper detail is needed.
   - Use calculateMetrics for exact quantitative comparisons, growth rates, percentages, or numeric statistics—never do mental arithmetic.
2. Verify provenance: separate verified facts returned by tools from inference, and include exact URLs for claims.
3. For substantial multi-point research or whenever asked for a brief/summary/report, call publishResearchBrief once your research is complete so the user gets an interactive, exportable Brief card alongside your prose synthesis.`;

/**
 * Create a configurable ToolLoopAgent instance. Accepts an optional model override
 * so deterministic test suites can inject MockLanguageModelV4 while runtime requests
 * resolve AI Gateway "provider/model" strings via prepareCall.
 */
export function createResearchAgent(modelOverride?: LanguageModel) {
  return new ToolLoopAgent({
    id: 'vercel-research-agent',
    model: modelOverride ?? resolveModelId(),
    instructions: BASE_INSTRUCTIONS,
    tools: researchTools,
    callOptionsSchema,
    stopWhen: isStepCount(8),
    prepareCall: ({ options, ...settings }) => {
      const selectedModelId = resolveModelId(options.model);
      const depthGuidance =
        options.depth === 'deep'
          ? 'Research depth: DEEP. Cross-reference multiple tools, fetch at least one primary URL when available, run quantitative checks where relevant, and publish a comprehensive Research Brief.'
          : 'Research depth: QUICK. Gather targeted evidence efficiently in 2-4 tool steps and answer concisely with citations.';
      const citationGuidance =
        options.citationStyle === 'detailed'
          ? 'Citation style: DETAILED. Explicitly quote key figures, publication timestamps, and source URLs.'
          : 'Citation style: CONCISE. Link sources inline cleanly.';

      return {
        ...settings,
        model: modelOverride ?? selectedModelId,
        stopWhen: isStepCount(options.depth === 'deep' ? 10 : 6),
        instructions: `${BASE_INSTRUCTIONS}\n\n${depthGuidance}\n${citationGuidance}`,
      };
    },
    onStepEnd: ({ stepNumber, usage, finishReason, toolCalls }) => {
      metric('research.agent.step_tokens', usage.totalTokens ?? 0, {
        finish_reason: finishReason,
      });
      if (toolCalls.length > 0) {
        metric('research.agent.tool_calls', toolCalls.length, {
          step: String(stepNumber),
        });
      }
    },
    onEnd: ({ steps, usage, stoppedBy }) => {
      metric('research.agent.completed', 1, {
        stopped_by: stoppedBy ?? 'unknown',
        steps: String(steps.length),
      });
      metric('research.agent.total_tokens', usage.totalTokens ?? 0, {
        stopped_by: stoppedBy ?? 'unknown',
      });
    },
  });
}

export const researchAgent = createResearchAgent();

export type ResearchAgentUIMessage = InferAgentUIMessage<
  typeof researchAgent,
  ResearchMessageMetadata
>;
