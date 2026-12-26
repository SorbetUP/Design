import type { ImageAttachmentDraft } from '@/app/ai/attachment/image/types'
import type { ReferencedNode } from '@/app/ai/chat/context'
import type { ChatReferenceCandidate } from '@/app/ai/chat/references'

export interface ChatSubmission {
  modelText: string
  displayText: string
  images: ImageAttachmentDraft[]
  nodes: ReferencedNode[]
  references: ChatReferenceCandidate[]
  boardId: string | null
  workspaceId?: string
}
