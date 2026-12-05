import { z } from 'zod';

export const confidenceLevelSchema = z.enum(['high', 'medium', 'low']);

export const citationSchema = z.object({
  title: z.string().describe('Short descriptive title of the source'),
  url: z.string().describe('Direct public URL of the source'),
  relevance: z.string().describe('How this source supports the finding'),
});

export const findingSchema = z.object({
  claim: z.string().describe('Concise, verifiable research finding'),
  evidence: z.string().describe('Concrete supporting detail or metric from retrieved sources'),
  confidence: confidenceLevelSchema,
});

export const researchBriefSchema = z.object({
  title: z.string().describe('Clear report headline for the research topic'),
  executiveSummary: z.string().describe('2-4 sentence executive synthesis of verified facts'),
  overallConfidence: confidenceLevelSchema,
  keyFindings: z
    .array(findingSchema)
    .min(1)
    .max(8)
    .describe('Structured findings backed by retrieved sources or calculations'),
  openQuestions: z
    .array(z.string())
    .describe('Remaining ambiguities, data gaps, or follow-up questions'),
  recommendedNextSteps: z
    .array(z.string())
    .describe('Concrete actionable next steps based on the findings'),
  citations: z
    .array(citationSchema)
    .describe('Verified URLs and references consulted during research'),
});

export type ResearchBrief = z.infer<typeof researchBriefSchema>;

export const researchDepthSchema = z.enum(['quick', 'deep']);
export type ResearchDepth = z.infer<typeof researchDepthSchema>;

export const callOptionsSchema = z.object({
  model: z.string().optional(),
  depth: researchDepthSchema.default('quick'),
  citationStyle: z.enum(['concise', 'detailed']).default('concise'),
});

export type ResearchCallOptions = z.infer<typeof callOptionsSchema>;

export const messageMetadataSchema = z.object({
  createdAt: z.number().optional(),
  model: z.string().optional(),
  depth: researchDepthSchema.optional(),
  inputTokens: z.number().optional(),
  outputTokens: z.number().optional(),
  totalTokens: z.number().optional(),
  finishReason: z.string().optional(),
});

export type ResearchMessageMetadata = z.infer<typeof messageMetadataSchema>;

export function briefToMarkdown(brief: ResearchBrief): string {
  const lines: string[] = [
    `# ${brief.title}`,
    '',
    `**Overall Confidence:** ${brief.overallConfidence.toUpperCase()}`,
    '',
    '## Executive Summary',
    brief.executiveSummary,
    '',
    '## Key Findings',
    ...brief.keyFindings.map(
      (item, index) =>
        `${index + 1}. **[${item.confidence.toUpperCase()}] ${item.claim}**\n   - Evidence: ${item.evidence}`,
    ),
  ];

  if (brief.citations.length > 0) {
    lines.push(
      '',
      '## Citations',
      ...brief.citations.map(
        (c) => `- [${c.title}](${c.url}) — ${c.relevance}`,
      ),
    );
  }

  if (brief.openQuestions.length > 0) {
    lines.push(
      '',
      '## Open Questions',
      ...brief.openQuestions.map((q) => `- ${q}`),
    );
  }

  if (brief.recommendedNextSteps.length > 0) {
    lines.push(
      '',
      '## Recommended Next Steps',
      ...brief.recommendedNextSteps.map((step, i) => `${i + 1}. ${step}`),
    );
  }

  return lines.join('\n');
}
