import type { Context } from 'hono';
import type { AppContext } from '@/index';
import { AIService, createAiClient } from '@/partykit/internal/AI.service';
import { DEFAULT_MODEL } from '@/schema/ai.zod';
import { expect, step } from './check';

/** The model call, on an object so tests can stub it without reaching OpenRouter. */
export const aiCanary = {
  reply: async (env: AppContext['Bindings']) => {
    const reply = await createAiClient(env).chat.completions.create({
      model: DEFAULT_MODEL,
      messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
      max_tokens: AIService.MAX_TOKENS,
      ...({ reasoning: AIService.REASONING } as object),
    });
    const choice = reply.choices[0];
    return {
      content: choice?.message?.content ?? '',
      finishReason: choice?.finish_reason ?? null,
    };
  },
};

/**
 * Gets one reply from the AI chat's default model with the same key and
 * settings rooms use. A revoked OpenRouter key failed every interview's AI chat
 * for weeks before a customer told us, twice.
 */
export async function checkAiChat(ctx: Context<AppContext>) {
  const { content, finishReason } = await step('reply', () => aiCanary.reply(ctx.env));
  expect(content.trim(), 'reply', `${DEFAULT_MODEL} returned no content`, { finishReason });
}
