import type { LanguageModel } from 'ai';

export enum LLMProvider {
    OPENROUTER = 'openrouter',
}

export enum OPENROUTER_MODELS {
    // Generate object does not work for Anthropic models https://github.com/OpenRouterTeam/ai-sdk-provider/issues/165
    CLAUDE_4_5_SONNET = 'anthropic/claude-sonnet-4.5',
    CLAUDE_3_5_HAIKU = 'anthropic/claude-3.5-haiku',
    OPEN_AI_GPT_5 = 'openai/gpt-5',
    OPEN_AI_GPT_5_MINI = 'openai/gpt-5-mini',
    OPEN_AI_GPT_5_NANO = 'openai/gpt-5-nano',
    OPENCODEX_GPT_5_6_LUNA = 'gpt-5.6-luna',
    OPENCODEX_GPT_5_6_SOL = 'gpt-5.6-sol',
    OPENCODEX_GPT_5_6_TERRA = 'gpt-5.6-terra',
    OPENCODEX_GPT_5_5 = 'gpt-5.5',
    OPENCODEX_GPT_5_4_MINI = 'gpt-5.4-mini',
}

export enum ReasoningEffort {
    NONE = 'none',
    LOW = 'low',
    MEDIUM = 'medium',
    HIGH = 'high',
    XHIGH = 'xhigh',
    MAX = 'max',
    ULTRA = 'ultra',
}

interface ModelMapping {
    [LLMProvider.OPENROUTER]: string;
}

export type InitialModelPayload = {
    [K in keyof ModelMapping]: {
        provider: K;
        model: ModelMapping[K];
        reasoningEffort?: ReasoningEffort;
        baseUrl?: string;
    };
}[keyof ModelMapping];

export type ChatModelPreferences = {
    model: string;
    reasoningEffort: ReasoningEffort;
    opencodexBaseUrl?: string;
};

export type ModelConfig = {
    model: LanguageModel;
    providerOptions?: Record<string, any>;
    headers?: Record<string, string>;
    maxOutputTokens: number;
};

export const MODEL_MAX_TOKENS = {
    [OPENROUTER_MODELS.CLAUDE_4_5_SONNET]: 200000,
    [OPENROUTER_MODELS.CLAUDE_3_5_HAIKU]: 200000,
    [OPENROUTER_MODELS.OPEN_AI_GPT_5_NANO]: 400000,
    [OPENROUTER_MODELS.OPEN_AI_GPT_5_MINI]: 400000,
    [OPENROUTER_MODELS.OPEN_AI_GPT_5]: 400000,
    [OPENROUTER_MODELS.OPENCODEX_GPT_5_6_LUNA]: 922000,
    [OPENROUTER_MODELS.OPENCODEX_GPT_5_6_SOL]: 922000,
    [OPENROUTER_MODELS.OPENCODEX_GPT_5_6_TERRA]: 922000,
    [OPENROUTER_MODELS.OPENCODEX_GPT_5_5]: 272000,
    [OPENROUTER_MODELS.OPENCODEX_GPT_5_4_MINI]: 272000,
} as const;

export type OpenCodexModelInfo = {
    id: string;
    label: string;
    supportsReasoning: boolean;
    reasoningEfforts: ReasoningEffort[];
};
