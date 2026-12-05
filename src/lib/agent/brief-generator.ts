import { Output, generateText, type LanguageModel, type UIMessage } from 'ai';
import { metric } from '@vercel/functions';
import { resolveModelId } from './models';
import { briefToMarkdown, researchBriefSchema, type ResearchBrief } from './schemas';

export interface BriefSynthesisResult {
  brief: ResearchBrief;
  markdown: string;
  model: string;
  totalTokens: number;
}

function serializeTranscript(messages: UIMessage[]): string {
  return messages
    .map((message) => {
      const partsSummary = message.parts
        .map((part) => {
          if (part.type === 'text') return part.text;
          if (part.type === 'source-url') return `[Source: ${part.title ?? part.url} (${part.url})]`;
          if (part.type.startsWith('tool-') && 'output' in part && part.output !== undefined) {
            return `[Tool ${part.type.slice(5)} output]: ${JSON.stringify(part.output)}`;
          }
          return '';
        })
        .filter(Boolean)
        .join('\n');

      return `${message.role.toUpperCase()}:\n${partsSummary}`;
    })
    .filter((entry) => entry.trim().length > 0)
    .join('\n\n---\n\n');
}

/**
 * Synthesize a schema-validated Research Brief from a conversation transcript
 * using AI SDK v7 generateText + Output.object().
 */
export async function generateResearchBrief(params: {
  messages: UIMessage[];
  modelId?: string;
  modelOverride?: LanguageModel;
}): Promise<BriefSynthesisResult> {
  const modelId = resolveModelId(params.modelId);
  const startedAt = performance.now();
  const transcript = serializeTranscript(params.messages);

  try {
    const result = await generateText({
      model: params.modelOverride ?? modelId,
      output: Output.object({ schema: researchBriefSchema }),
      instructions:
        'Convert the research conversation and tool outputs into an objective, structured Research Brief. Only include claims and URLs grounded in the transcript.',
      prompt: `Synthesize the following research session into a structured Research Brief:\n\n${transcript}`,
    });

    metric('research.brief.generated', 1, { outcome: 'success' });

    return {
      brief: result.output,
      markdown: briefToMarkdown(result.output),
      model: modelId,
      totalTokens: result.usage.totalTokens ?? 0,
    };
  } catch (error) {
    metric('research.brief.generated', 1, { outcome: 'error' });
    throw error;
  } finally {
    metric('research.brief.duration_ms', Math.round(performance.now() - startedAt));
  }
}
