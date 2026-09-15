import localforage from 'localforage';
import type { ChatConversation, ChatMessage } from '@onlook/models';

const localChatStore = localforage.createInstance({
    name: 'onlook-local',
    storeName: 'chat',
});

const messagesKey = (conversationId: string) => `messages:${conversationId}`;
const conversationsKey = (projectId: string) => `conversations:${projectId}`;

export async function loadLocalChatMessages(conversationId: string): Promise<ChatMessage[]> {
    try {
        const messages = await localChatStore.getItem<ChatMessage[]>(messagesKey(conversationId));
        return Array.isArray(messages) ? messages : [];
    } catch {
        return [];
    }
}

export async function saveLocalChatMessages(
    conversationId: string,
    messages: ChatMessage[],
): Promise<void> {
    try {
        await localChatStore.setItem(messagesKey(conversationId), messages);
    } catch {
        // Local mode should remain usable even when browser storage is blocked.
    }
}

export async function loadLocalChatConversations(projectId: string): Promise<ChatConversation[]> {
    try {
        const conversations = await localChatStore.getItem<ChatConversation[]>(conversationsKey(projectId));
        return Array.isArray(conversations) ? conversations : [];
    } catch {
        return [];
    }
}

export async function saveLocalChatConversations(
    projectId: string,
    conversations: ChatConversation[],
): Promise<void> {
    try {
        await localChatStore.setItem(conversationsKey(projectId), conversations);
    } catch {
        // Local mode should remain usable even when browser storage is blocked.
    }
}
