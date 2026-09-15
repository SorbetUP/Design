import { env } from '@/env';
import { normalizeOpenCodexBaseUrl } from '@/utils/opencodex-settings';
import { ReasoningEffort, type OpenCodexModelInfo } from '@onlook/models';
import { NextRequest } from 'next/server';

type OpenCodexModel = {
    id?: unknown;
    supports_reasoning_effort?: unknown;
    reasoning_efforts?: unknown;
    capabilities?: { reasoning_effort?: unknown; supports_reasoning?: unknown };
};

function modelLabel(id: string): string {
    const shortId = id.split('/').pop() ?? id;
    if (/^gpt-\d/i.test(shortId)) {
        const [, version, ...name] = shortId.split('-');
        return `GPT-${version} ${name.join(' ')}`.replace(/\b\w/g, (letter) => letter.toUpperCase());
    }
    return shortId
        .replace(/[-_]+/g, ' ')
        .replace(/\bgpt\b/gi, 'GPT')
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function isNativeOpenCodexModel(id: string): boolean {
    return !id.includes('/') || /^(gpt-|codex[-_])/i.test(id);
}

function toReasoningEfforts(model: OpenCodexModel): ReasoningEffort[] {
    const values = Array.isArray(model.reasoning_efforts)
        ? model.reasoning_efforts.map((item) => (typeof item === 'string' ? item : (item as { value?: unknown })?.value))
        : Array.isArray(model.capabilities?.reasoning_effort)
            ? model.capabilities.reasoning_effort
            : [];

    return values.filter((value): value is ReasoningEffort =>
        typeof value === 'string' && Object.values(ReasoningEffort).includes(value as ReasoningEffort),
    );
}

function sanitizeModel(model: OpenCodexModel): OpenCodexModelInfo | null {
    if (typeof model.id !== 'string' || !model.id.trim()) {
        return null;
    }
    const reasoningEfforts = toReasoningEfforts(model);
    return {
        id: model.id,
        label: modelLabel(model.id),
        supportsReasoning: model.supports_reasoning_effort === true || model.capabilities?.supports_reasoning === true,
        reasoningEfforts,
    };
}

export async function GET(request: NextRequest) {
    try {
        const requestedBaseUrl = request.nextUrl.searchParams.get('baseUrl');
        const baseUrl = normalizeOpenCodexBaseUrl(requestedBaseUrl ?? env.OPENCODEX_BASE_URL);
        const response = await fetch(`${baseUrl}/models`, {
            headers: env.OPENCODEX_API_KEY ? { Authorization: `Bearer ${env.OPENCODEX_API_KEY}` } : undefined,
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) {
            return Response.json({ error: `OpenCodex returned ${response.status}` }, { status: 502 });
        }

        const payload = await response.json() as { data?: OpenCodexModel[] };
        const models = Array.from(new Map((payload.data ?? [])
            .map(sanitizeModel)
            .filter((model): model is OpenCodexModelInfo => model !== null)
            .map((model) => [model.id, model] as const)).values())
            .sort((a, b) => {
                const nativeOrder = Number(isNativeOpenCodexModel(b.id)) - Number(isNativeOpenCodexModel(a.id));
                return nativeOrder || a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
            });
        return Response.json({ baseUrl, models }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : 'Unable to reach OpenCodex' }, { status: 502 });
    }
}
