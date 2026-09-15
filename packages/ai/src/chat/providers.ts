import {
    LLMProvider,
    MODEL_MAX_TOKENS,
    OPENROUTER_MODELS,
    type InitialModelPayload,
    type ModelConfig
} from '@onlook/models';
import { assertNever } from '@onlook/utility';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import type { LanguageModel } from 'ai';

export function initModel({
    provider: requestedProvider,
    model: requestedModel,
}: InitialModelPayload): ModelConfig {
    let model: LanguageModel;
    let providerOptions: Record<string, any> | undefined;
    let headers: Record<string, string> | undefined;
    let maxOutputTokens: number = MODEL_MAX_TOKENS[requestedModel];

    switch (requestedProvider) {
        case LLMProvider.OPENROUTER:
            model = getOpenCodexProvider();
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

function getOpenCodexProvider(): LanguageModel {
    const opencodex = createOpenRouter({
        baseURL: process.env.OPENCODEX_BASE_URL ?? 'http://127.0.0.1:10100/v1',
        // The local OpenCodex proxy may not require authentication, but the
        // OpenAI-compatible SDK still requires a non-empty apiKey value.
        apiKey: process.env.OPENCODEX_API_KEY ?? 'local-development',
        compatibility: 'compatible',
    });
    return opencodex(process.env.OPENCODEX_MODEL ?? 'gpt-5.5');
}
