import {
    LLMProvider,
    MODEL_MAX_TOKENS,
    OPENROUTER_MODELS,
    ReasoningEffort,
    type InitialModelPayload,
    type ModelConfig
} from '@onlook/models';
import { assertNever } from '@onlook/utility';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import type { LanguageModel } from 'ai';

export function initModel({
    provider: requestedProvider,
    model: requestedModel,
    reasoningEffort,
    baseUrl,
}: InitialModelPayload): ModelConfig {
    let model: LanguageModel;
    let providerOptions: Record<string, any> | undefined;
    let headers: Record<string, string> | undefined;
    let maxOutputTokens: number = MODEL_MAX_TOKENS[requestedModel as keyof typeof MODEL_MAX_TOKENS] ?? 128000;

    switch (requestedProvider) {
        case LLMProvider.OPENROUTER:
            model = getOpenCodexProvider(requestedModel, baseUrl);
            if (reasoningEffort && reasoningEffort !== ReasoningEffort.NONE) {
                providerOptions = {
                    openrouter: {
                        reasoning_effort: reasoningEffort,
                        reasoning: {
                            effort: reasoningEffort,
                        },
                    },
                };
            }
            break;
        default:
            assertNever(requestedProvider);
    }

    return {
        model,
        providerOptions,
        headers,
        maxOutputTokens,
    };
}

function getOpenCodexProvider(requestedModel: string, baseUrl?: string): LanguageModel {
    const opencodex = createOpenRouter({
        baseURL: baseUrl ?? process.env.OPENCODEX_BASE_URL ?? 'http://127.0.0.1:10100/v1',
        // The local OpenCodex proxy may not require authentication, but the
        // OpenAI-compatible SDK still requires a non-empty apiKey value.
        apiKey: process.env.OPENCODEX_API_KEY ?? 'local-development',
        compatibility: 'compatible',
    });
    const isLegacyModel = requestedModel.startsWith('openai/') || requestedModel.startsWith('anthropic/');
    const modelId = !isLegacyModel && requestedModel.trim().length > 0
        ? requestedModel
        : process.env.OPENCODEX_MODEL ?? OPENROUTER_MODELS.OPENCODEX_GPT_5_5;
    return opencodex(modelId);
}
