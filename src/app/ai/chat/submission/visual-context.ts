import type { FileUIPart } from 'ai'

import type { snapshotNode } from '@/app/ai/attachment/node/snapshot'
import {
  imageNodesInBoard,
  renderVisualContextAttachment
} from '@/app/ai/attachment/node/visual-context'
import type { ChatSubmission } from '@/app/ai/chat/submission/types'
import type { EditorStore } from '@/app/editor/active-store'
import { loadWorkspaceSnapshot } from '@/app/integrations/onlook/storage'

export interface VisualContext {
  files: FileUIPart[]
  presentations: NonNullable<ReturnType<typeof snapshotNode>>[]
}

function referenceFile(reference: ChatSubmission['references'][number]): FileUIPart | null {
  if (!reference.dataUrl) return null
  return {
    type: 'file',
    mediaType: reference.mimeType?.startsWith('image/') ? reference.mimeType : 'image/png',
    filename: /\.(?:png|jpe?g|webp)$/i.test(reference.name)
      ? reference.name
      : `${reference.name || 'reference'}.png`,
    url: reference.dataUrl
  }
}

export async function buildVisualContext(
  editor: EditorStore,
  messageId: string,
  submission: ChatSubmission
): Promise<VisualContext> {
  const files: FileUIPart[] = []
  const presentations: NonNullable<ReturnType<typeof snapshotNode>>[] = []
  const includedURLs = new Set<string>()

  const addFile = (file: FileUIPart | null) => {
    if (!file || includedURLs.has(file.url)) return
    includedURLs.add(file.url)
    files.push(file)
  }

  if (submission.boardId) {
    const board = await renderVisualContextAttachment(
      editor,
      messageId,
      submission.boardId,
      'Board'
    )
    if (board) {
      addFile(board.file)
      presentations.push(board.presentation)
    }
  }

  const includeAllImages = submission.references.some((reference) => reference.kind === 'images')
  const imageNodeIds = new Set(
    submission.references
      .filter((reference) => reference.kind === 'image-node' && reference.nodeId)
      .map((reference) => reference.nodeId as string)
  )
  if (includeAllImages && submission.boardId) {
    for (const node of imageNodesInBoard(editor, submission.boardId)) imageNodeIds.add(node.id)
  }
  for (const nodeId of [...imageNodeIds].slice(0, 4)) {
    const image = await renderVisualContextAttachment(editor, messageId, nodeId)
    if (!image) continue
    addFile(image.file)
    presentations.push(image.presentation)
  }

  for (const reference of submission.references) addFile(referenceFile(reference))
  const themeReferenceIds = submission.references
    .filter((reference) => reference.kind === 'theme')
    .flatMap((reference) => reference.referenceIds ?? [])
  if (themeReferenceIds.length > 0) {
    const snapshot = loadWorkspaceSnapshot(
      submission.workspaceId || editor.state.documentName || 'default'
    )
    for (const referenceId of [...new Set(themeReferenceIds)].slice(0, 8)) {
      const reference = snapshot.references.find((entry) => entry.id === referenceId)
      if (!reference?.dataUrl) continue
      addFile({
        type: 'file',
        mediaType: reference.mimeType?.startsWith('image/') ? reference.mimeType : 'image/png',
        filename: /\.(?:png|jpe?g|webp)$/i.test(reference.name)
          ? reference.name
          : `${reference.name || 'theme-reference'}.png`,
        url: reference.dataUrl
      })
    }
  }
  return { files, presentations }
}
