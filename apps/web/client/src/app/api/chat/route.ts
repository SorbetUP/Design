import { api } from '@/trpc/server';
import { getCurrentSession, isLocalAuthBypassEnabled } from '@/utils/local-auth';
import { trackEvent } from '@/utils/analytics/server';
import { createRootAgentStream } from '@onlook/ai';
import { toDbMessage } from '@onlook/db';
import {
    ChatType,
    ReasoningEffort,
    type ChatMessage,
    type ChatMetadata,
} from '@onlook/models';
import { type NextRequest } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { checkMessageLimit, decrementUsage, errorHandler, getSupabaseUser, incrementUsage } from './helpers';

export async function POST(req: NextRequest) {
    try {
        const user = isLocalAuthBypassEnabled
            ? (await getCurrentSession())?.user ?? null
            : await getSupabaseUser(req);
        if (!user) {
            return new Response(JSON.stringify({
                error: 'Unauthorized, no user found. Please login again.',
                code: 401
            }), {
                status: 401,
                headers: { 'Content-Type': 'application/json' }
            });
        }
        if (!isLocalAuthBypassEnabled) {
            const usageCheckResult = await checkMessageLimit(req);
            if (usageCheckResult.exceeded) {
                trackEvent({
                    distinctId: user.id,
                    event: 'message_limit_exceeded',
                    properties: {
                        usage: usageCheckResult.usage,
                    },
                });
                return new Response(JSON.stringify({
                    error: 'Message limit exceeded. Please upgrade to a paid plan.',
                    code: 402,
                    usage: usageCheckResult.usage,
                }), {
                    status: 402,
                    headers: { 'Content-Type': 'application/json' }
                });
            }
        }

        return streamResponse(req, user.id);
    } catch (error: unknown) {
        console.error('Error in chat', error);
        return new Response(JSON.stringify({
            error: error instanceof Error ? error.message : String(error),
            code: 500,
        }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

export const streamResponse = async (req: NextRequest, userId: string) => {
    const body = await req.json();
    const { messages, chatType, conversationId, projectId, model, reasoningEffort, opencodexBaseUrl, referenceContext } = body as {
        messages: ChatMessage[],
        chatType: ChatType,
        conversationId: string,
        projectId: string,
        model?: string,
        reasoningEffort?: string,
        opencodexBaseUrl?: string,
        referenceContext?: string,
    };
    const selectedModel = typeof model === 'string' && model.trim().length > 0 && model.length <= 240
        ? model.trim()
        : undefined;
    const selectedReasoningEffort = Object.values(ReasoningEffort).includes(reasoningEffort as ReasoningEffort)
        ? reasoningEffort as ReasoningEffort
        : undefined;
    // Updating the usage record and rate limit is done here to avoid
    // abuse in the case where a single user sends many concurrent requests.
    // If the call below fails, the user will not be penalized.
    let usageRecord: {
        usageRecordId: string | undefined;
        rateLimitId: string | undefined;
    } | null = null;

    try {
        const lastUserMessage = messages.findLast((message) => message.role === 'user');
        const traceId = lastUserMessage?.id ?? uuidv4();

        if (chatType === ChatType.EDIT && !isLocalAuthBypassEnabled) {
            usageRecord = await incrementUsage(req, traceId);
        }
        const stream = createRootAgentStream({
            chatType,
            conversationId,
            projectId,
            userId,
            traceId,
            messages,
            model: selectedModel,
            reasoningEffort: selectedReasoningEffort,
            baseUrl: typeof opencodexBaseUrl === 'string' ? opencodexBaseUrl : undefined,
            referenceContext: typeof referenceContext === 'string' ? referenceContext.slice(0, 50000) : undefined,
        });
        return stream.toUIMessageStreamResponse<ChatMessage>(
            {
                originalMessages: messages,
                generateMessageId: () => uuidv4(),
                messageMetadata: ({ part }) => {
                    return {
                        createdAt: new Date(),
                        conversationId,
                        context: [],
                        checkpoints: [],
                        finishReason: part.type === 'finish-step' ? part.finishReason : undefined,
                        usage: part.type === 'finish-step' ? part.usage : undefined,
                    } satisfies ChatMetadata;
                },
                onFinish: async ({ messages: finalMessages }) => {
                    const messagesToStore = finalMessages
                        .filter(msg =>
                            (msg.role === 'user' || msg.role === 'assistant')
                        )
                        .map(msg => toDbMessage(msg, conversationId));

            if (!isLocalAuthBypassEnabled) {
                await api.chat.message.replaceConversationMessages({
                    conversationId,
                    messages: messagesToStore,
                });
            }
                },
                onError: errorHandler,
            }
        );
    } catch (error) {
        console.error('Error in streamResponse setup', error);
        // If there was an error setting up the stream and we incremented usage, revert it
        if (usageRecord) {
            await decrementUsage(req, usageRecord);
        }
        throw error;
    }
}
