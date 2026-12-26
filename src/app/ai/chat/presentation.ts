import { shallowReactive } from 'vue'

import { stripReferencedNodeContext } from '@/app/ai/chat/context'
import { stripChatReferenceContext } from '@/app/ai/chat/references'

const visibleText = shallowReactive(new Map<string, string>())

export function visibleMessageText(messageId: string, fallback: string): string {
  return visibleText.get(messageId) ?? fallback
}

export function visibleUserMessageText(messageId: string, text: string): string {
  return visibleMessageText(messageId, stripChatReferenceContext(stripReferencedNodeContext(text)))
}

export function setVisibleMessageText(messageId: string, text: string): void {
  visibleText.set(messageId, text)
}

export function clearVisibleMessageText(): void {
  visibleText.clear()
}
