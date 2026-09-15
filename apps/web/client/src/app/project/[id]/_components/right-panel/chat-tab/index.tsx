import { api } from '@/trpc/react';
import { isLocalAuthBypassEnabled } from '@/utils/local-auth-client';
import { loadLocalChatMessages } from '@/utils/local-chat-storage';
import type { ChatMessage } from '@onlook/models';
import { Icons } from '@onlook/ui/icons/index';
import { useEffect, useState } from 'react';
import { ChatTabContent } from './chat-tab-content';

interface ChatTabProps {
    conversationId: string;
    projectId: string;
}

export const ChatTab = ({ conversationId, projectId }: ChatTabProps) => {
    const { data: serverMessages, isLoading: serverMessagesLoading } = api.chat.message.getAll.useQuery(
        { conversationId: conversationId },
        { enabled: !!conversationId },
    );
    const [localMessages, setLocalMessages] = useState<ChatMessage[] | null>(null);

    useEffect(() => {
        if (!isLocalAuthBypassEnabled || !conversationId) {
            return;
        }

        let cancelled = false;
        setLocalMessages(null);
        void loadLocalChatMessages(conversationId).then((messages) => {
            if (!cancelled) {
                setLocalMessages(messages);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [conversationId]);

    const initialMessages = isLocalAuthBypassEnabled ? localMessages : serverMessages;
    const isLoading = isLocalAuthBypassEnabled
        ? localMessages === null
        : serverMessagesLoading;

    if (!initialMessages || isLoading) {
        return (
            <div className="flex-1 flex items-center justify-center w-full h-full text-foreground-secondary" >
                <Icons.LoadingSpinner className="animate-spin mr-2" />
                <p>Loading messages...</p>
            </div >
        );
    }

    return (
        <ChatTabContent
            // Used to force re-render the use-chat hook when the conversationId changes
            key={conversationId}
            conversationId={conversationId}
            projectId={projectId}
            initialMessages={initialMessages}
        />
    );
};
