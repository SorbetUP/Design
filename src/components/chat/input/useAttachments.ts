import { useFileDialog } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, type Ref } from 'vue'

import type { Editor } from '@open-pencil/core/editor'
import { useEditorEvent } from '@open-pencil/vue'

import {
  createImagePreviewURL,
  revokeImagePreviewURL,
  validateImageAttachmentFile
} from '@/app/ai/attachment/image/prepare'
import { MAX_IMAGE_ATTACHMENTS, type ImageAttachmentDraft } from '@/app/ai/attachment/image/types'
import {
  appendReferencedNodeContext,
  MAX_REFERENCED_NODES,
  resolveMentionCandidates,
  resolveMentionedNodes,
  resolveReferencedNodes
} from '@/app/ai/chat/context'
import {
  appendChatReferenceContext,
  buildChatReferenceCandidates,
  resolveChatReferences
} from '@/app/ai/chat/references'
import type { ChatSubmission } from '@/app/ai/chat/submission/types'
import {
  resolveBoardId,
  resolveBoardScope,
  resolvePreferredBoardId
} from '@/app/editor/boards/scope'
import { useOnlookWorkspace } from '@/app/integrations/onlook/use'

interface AttachmentDraftOptions {
  editor: Editor
  selectedIds: Ref<Set<string>>
  reportError: (message: string) => void
}

export function useAttachmentDrafts(options: AttachmentDraftOptions) {
  const images = ref<ImageAttachmentDraft[]>([])
  const nodeIds = ref<string[]>([])
  const referenceIds = ref<string[]>([])
  const mentionRevision = ref(0)
  const { snapshot: workspaceSnapshot, documentId } = useOnlookWorkspace()
  const refreshMentions = () => mentionRevision.value++
  useEditorEvent('graph:replaced', refreshMentions)
  useEditorEvent('page:changed', refreshMentions)
  useEditorEvent('node:created', refreshMentions)
  useEditorEvent('node:updated', refreshMentions)
  useEditorEvent('node:deleted', refreshMentions)
  const boardScope = computed(() =>
    resolveBoardScope(options.editor.graph, {
      pageId: options.editor.state.currentPageId,
      selectedIds: options.selectedIds.value
    })
  )
  const nodes = computed(() =>
    resolveReferencedNodes(options.editor.graph, nodeIds.value, allowedContextNodeIds.value)
  )
  const allowedContextNodeIds = computed(() =>
    boardScope.value.boardIds.size > 0
      ? boardScope.value.nodeIds
      : new Set([...options.selectedIds.value, ...nodeIds.value])
  )
  const mentionCandidates = computed(() => {
    void mentionRevision.value
    const frameIds: string[] = []
    const pageId = options.editor.state.currentPageId
    const belongsToCurrentPage = (id: string): boolean => {
      let node = options.editor.graph.getNode(id)
      const visited = new Set<string>()
      while (node && !visited.has(node.id)) {
        if (node.id === pageId) return true
        visited.add(node.id)
        node = node.parentId ? options.editor.graph.getNode(node.parentId) : undefined
      }
      return false
    }
    for (const node of options.editor.graph.getAllNodes()) {
      if (node.type === 'FRAME' && belongsToCurrentPage(node.id)) frameIds.push(node.id)
    }
    return resolveMentionCandidates(options.editor.graph, frameIds, [...options.selectedIds.value])
  })
  const referenceCandidates = computed(() => {
    void mentionRevision.value
    return buildChatReferenceCandidates(
      options.editor.graph,
      options.editor.state.currentPageId,
      workspaceSnapshot
    )
  })
  const references = computed(() => {
    const byId = new Map(referenceCandidates.value.map((reference) => [reference.id, reference]))
    return referenceIds.value
      .map((id) => byId.get(id))
      .filter((reference): reference is NonNullable<typeof reference> => reference !== undefined)
  })
  const scopedSelectedIds = computed(() =>
    [...options.selectedIds.value].filter((id) => allowedContextNodeIds.value.has(id))
  )
  const selectedNodeIds = computed(() =>
    scopedSelectedIds.value.filter((id) => nodeIds.value.includes(id))
  )
  const canToggleSelection = computed(
    () =>
      scopedSelectedIds.value.length > 0 &&
      (selectedNodeIds.value.length > 0 || nodes.value.length < MAX_REFERENCED_NODES)
  )
  const selectionActive = computed(
    () =>
      scopedSelectedIds.value.length > 0 &&
      selectedNodeIds.value.length === scopedSelectedIds.value.length
  )
  const {
    open: openImageDialog,
    reset: resetImageDialog,
    onChange: onImageChange
  } = useFileDialog({
    accept: 'image/png,image/jpeg,image/webp',
    multiple: true,
    reset: true
  })

  function addImages(files: File[]): void {
    const available = MAX_IMAGE_ATTACHMENTS - images.value.length
    if (available <= 0) {
      options.reportError(`You can attach up to ${MAX_IMAGE_ATTACHMENTS} images.`)
      resetImageDialog()
      return
    }
    for (const file of files.slice(0, available)) {
      const validationError = validateImageAttachmentFile(file)
      if (validationError) {
        options.reportError(validationError)
        continue
      }
      images.value.push({ file, previewURL: createImagePreviewURL(file) })
    }
    if (files.length > available) {
      options.reportError(`You can attach up to ${MAX_IMAGE_ATTACHMENTS} images.`)
    }
    resetImageDialog()
  }

  function removeImage(index: number): void {
    revokeImagePreviewURL(images.value[index].previewURL)
    images.value.splice(index, 1)
    resetImageDialog()
  }

  function removeNode(id: string): void {
    nodeIds.value = nodeIds.value.filter((candidate) => candidate !== id)
  }

  function addReference(id: string): void {
    if (referenceIds.value.includes(id)) return
    if (referenceCandidates.value.some((reference) => reference.id === id)) {
      referenceIds.value.push(id)
    }
  }

  function removeReference(id: string): void {
    referenceIds.value = referenceIds.value.filter((candidate) => candidate !== id)
  }

  function addNode(id: string): void {
    if (nodeIds.value.includes(id)) return
    const scope = resolveBoardScope(options.editor.graph, {
      pageId: options.editor.state.currentPageId,
      selectedIds: [...options.selectedIds.value, id]
    })
    const allowedNodeIds =
      scope.boardIds.size > 0
        ? scope.nodeIds
        : new Set([...options.selectedIds.value, ...nodeIds.value, id])
    nodeIds.value = resolveReferencedNodes(
      options.editor.graph,
      [...nodeIds.value, id],
      allowedNodeIds
    ).map((node) => node.id)
  }

  function toggleSelection(): void {
    if (selectedNodeIds.value.length > 0) {
      const selected = new Set(scopedSelectedIds.value)
      nodeIds.value = nodeIds.value.filter((id) => !selected.has(id))
      return
    }
    nodeIds.value = resolveReferencedNodes(
      options.editor.graph,
      [...nodeIds.value, ...scopedSelectedIds.value],
      allowedContextNodeIds.value
    ).map((node) => node.id)
  }

  function handlePaste(event: ClipboardEvent): void {
    const files = event.clipboardData?.files
    const pastedImages = files ? [...files].filter((file) => file.type.startsWith('image/')) : []
    if (pastedImages.length === 0) return
    event.preventDefault()
    addImages(pastedImages)
  }

  function takeSubmission(text: string): ChatSubmission {
    const submittedImages = images.value
    const mentionedNodes = resolveMentionedNodes(
      text,
      mentionCandidates.value,
      new Set(nodeIds.value)
    )
    const mentionedIds = mentionedNodes.map((node) => node.id)
    const targetIds = [...nodeIds.value, ...mentionedIds]
    const targetScope = resolveBoardScope(options.editor.graph, {
      pageId: options.editor.state.currentPageId,
      selectedIds: mentionedIds.length > 0 ? mentionedIds : options.selectedIds.value
    })
    const submittedNodes = resolveReferencedNodes(
      options.editor.graph,
      targetIds,
      targetScope.boardIds.size > 0
        ? targetScope.nodeIds
        : new Set([...options.selectedIds.value, ...mentionedIds, ...nodeIds.value])
    )
    const referencedInText = resolveChatReferences(
      text,
      referenceCandidates.value,
      new Set(referenceIds.value)
    )
    const referencesById = new Map(
      referenceCandidates.value.map((reference) => [reference.id, reference])
    )
    const submittedReferences = [
      ...referencedInText,
      ...referenceIds.value.flatMap((id) => {
        const reference = referencesById.get(id)
        return reference && !referencedInText.some((candidate) => candidate.id === id)
          ? [reference]
          : []
      })
    ]
    if (submittedReferences.some((reference) => reference.kind === 'images')) {
      const selectedIds = new Set(submittedReferences.map((reference) => reference.id))
      for (const reference of referenceCandidates.value) {
        if (
          reference.kind === 'reference' &&
          reference.mimeType?.startsWith('image/') &&
          !selectedIds.has(reference.id)
        ) {
          submittedReferences.push(reference)
          selectedIds.add(reference.id)
        }
      }
    }
    const pageId = options.editor.state.currentPageId
    const mentionedBoardId = mentionedIds
      .map((id) => resolveBoardId(options.editor.graph, id, pageId))
      .find((id): id is string => id !== null)
    const explicitBoardId = nodeIds.value
      .map((id) => resolveBoardId(options.editor.graph, id, pageId))
      .find((id): id is string => id !== null)
    const selectedBoardId = [...options.selectedIds.value]
      .map((id) => resolveBoardId(options.editor.graph, id, pageId))
      .find((id): id is string => id !== null)
    const boardId =
      mentionedBoardId ??
      explicitBoardId ??
      selectedBoardId ??
      (options.selectedIds.value.size === 0
        ? resolvePreferredBoardId(options.editor.graph, pageId, [])
        : null)
    if (mentionedIds.length > 0) {
      options.editor.select(mentionedIds)
    }
    images.value = []
    nodeIds.value = []
    referenceIds.value = []
    resetImageDialog()
    return {
      modelText: appendChatReferenceContext(
        appendReferencedNodeContext(text, submittedNodes),
        submittedReferences,
        workspaceSnapshot
      ),
      displayText: text,
      images: submittedImages,
      nodes: submittedNodes,
      references: submittedReferences,
      boardId,
      workspaceId: documentId.value
    }
  }

  function clear(): void {
    for (const image of images.value) revokeImagePreviewURL(image.previewURL)
    images.value = []
    nodeIds.value = []
    referenceIds.value = []
    resetImageDialog()
  }

  onImageChange((files) => {
    if (files) addImages([...files])
  })
  onBeforeUnmount(clear)

  return {
    images,
    nodes,
    canToggleSelection,
    selectionActive,
    openImageDialog,
    addImages,
    addNode,
    addReference,
    mentionCandidates,
    referenceCandidates,
    references,
    removeImage,
    removeNode,
    removeReference,
    toggleSelection,
    handlePaste,
    takeSubmission
  }
}
