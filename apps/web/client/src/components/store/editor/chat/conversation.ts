import { api } from '@/trpc/client';
import { isLocalAuthBypassEnabled } from '@/utils/local-auth-client';
import { loadLocalChatConversations, saveLocalChatConversations } from '@/utils/local-chat-storage';
import { type ChatConversation } from '@onlook/models';
import { AgentType } from '@onlook/models';
import { makeAutoObservable } from 'mobx';
import { toast } from 'sonner';
import { v4 as uuidv4 } from 'uuid';
import type { EditorEngine } from '../engine';

interface CurrentConversation extends ChatConversation {
    messageCount: number;
}

export class ConversationManager {
    current: CurrentConversation | null = null;
    conversations: ChatConversation[] = [];
    creatingConversation = false;

    constructor(private editorEngine: EditorEngine) {
        makeAutoObservable(this);
    }

    async applyConversations(conversations: ChatConversation[]) {
        this.conversations = conversations;
        if (conversations.length > 0 && conversations[0]) {
            const conversation = conversations[0];
            await this.selectConversation(conversation.id);
        } else {
            await this.startNewConversation();
        }
    }

    async getConversations(projectId: string): Promise<ChatConversation[]> {
        const res: ChatConversation[] | null = await this.getConversationsFromStorage(projectId);
        if (!res) {
            console.error('No conversations found');
            return [];
        }
        const conversations = res;

        const sorted = conversations.sort((a, b) => {
            return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        });
        return sorted || [];
    }

    setConversationLength(length: number) {
        if (this.current) {
            this.current = {
                ...this.current,
                messageCount: length,
            };
        }
    }

    async startNewConversation() {
        try {
            this.creatingConversation = true;
            if (this.current?.messageCount === 0 && !this.current?.title) {
                throw new Error('Current conversation is already empty.');
            }
            if (isLocalAuthBypassEnabled) {
                const now = new Date();
                const newConversation: ChatConversation = {
                    id: uuidv4(),
                    agentType: AgentType.ROOT,
                    title: null,
                    projectId: this.editorEngine.projectId,
                    createdAt: now,
                    updatedAt: now,
                    suggestions: [],
                };
                this.current = { ...newConversation, messageCount: 0 };
                this.conversations = [newConversation, ...this.conversations];
                await saveLocalChatConversations(this.editorEngine.projectId, this.conversations);
                return;
            }
            const newConversation = await api.chat.conversation.upsert.mutate({
                projectId: this.editorEngine.projectId,
            });
            this.current = {
                ...newConversation,
                messageCount: 0,
            };
            this.conversations.push(newConversation);
        } catch (error) {
            console.error('Error starting new conversation', error);
            toast.error('Error starting new conversation.', {
                description: error instanceof Error ? error.message : 'Unknown error',
            });
        } finally {
            this.creatingConversation = false;
        }
    }

    async selectConversation(id: string) {
        const match = this.conversations.find((c) => c.id === id);
        if (!match) {
            console.error('No conversation found with id', id);
            return;
        }

        this.current = {
            ...match,
            messageCount: 0,
        };
    }

    deleteConversation(id: string) {
        if (!this.current) {
            console.error('No conversation found');
            return;
        }

        const index = this.conversations.findIndex((c) => c.id === id);
        if (index === -1) {
            console.error('No conversation found with id', id);
            return;
        }
        this.conversations.splice(index, 1);
        void this.deleteConversationInStorage(id);
        if (this.current?.id === id) {
            if (this.conversations.length > 0 && !!this.conversations[0]) {
                void this.selectConversation(this.conversations[0].id);
            } else {
                void this.startNewConversation();
            }
        }
    }

    async generateTitle(content: string): Promise<void> {
        if (isLocalAuthBypassEnabled) {
            return;
        }
        if (!this.current) {
            console.error('No conversation found');
            return;
        }
        const title = await api.chat.conversation.generateTitle.mutate({
            conversationId: this.current?.id,
            content,
        });
        if (!title) {
            console.error('Error generating conversation title. No title returned.');
            return;
        }
        // Update local active conversation 
        this.current = {
            ...this.current,
            title,
        };
        // Update in local conversations list
        const index = this.conversations.findIndex((c) => c.id === this.current?.id);
        if (index !== -1 && this.conversations[index]) {
            this.conversations[index] = {
                ...this.conversations[index],
                title,
            };
        }
    }

    async getConversationsFromStorage(id: string): Promise<ChatConversation[] | null> {
        if (isLocalAuthBypassEnabled) {
            const localConversations = await loadLocalChatConversations(id);
            if (localConversations.length > 0) {
                return localConversations;
            }

            const initialConversations = await api.chat.conversation.getAll.query({ projectId: id });
            await saveLocalChatConversations(id, initialConversations);
            return initialConversations;
        }
        return api.chat.conversation.getAll.query({ projectId: id });
    }

    async upsertConversationInStorage(conversation: Partial<ChatConversation>): Promise<ChatConversation> {
        return await api.chat.conversation.upsert.mutate({
            ...conversation,
            projectId: this.editorEngine.projectId,
        });
    }

    async updateConversationInStorage(conversation: Partial<ChatConversation> & { id: string }) {
        if (isLocalAuthBypassEnabled) {
            this.conversations = this.conversations.map((item) =>
                item.id === conversation.id ? { ...item, ...conversation, updatedAt: new Date() } : item,
            );
            await saveLocalChatConversations(this.editorEngine.projectId, this.conversations);
            return;
        }
        await api.chat.conversation.update.mutate(conversation);
    }

    async deleteConversationInStorage(id: string) {
        if (isLocalAuthBypassEnabled) {
            await saveLocalChatConversations(
                this.editorEngine.projectId,
                this.conversations.filter((conversation) => conversation.id !== id),
            );
            return;
        }
        await api.chat.conversation.delete.mutate({ conversationId: id });
    }

    clear() {
        this.current = null;
        this.conversations = [];
    }
}
