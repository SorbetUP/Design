import { expect, test } from 'bun:test'

import { ref } from 'vue'

import { useChatSubmission } from '@/app/ai/chat/submission/use'

test('stopping visual context preparation prevents a stale user message', async () => {
  let releaseRender!: (data: Uint8Array) => void
  let markRenderStarted!: () => void
  const renderStarted = new Promise<void>((resolve) => {
    markRenderStarted = resolve
  })
  const render = new Promise<Uint8Array>((resolve) => {
    releaseRender = resolve
  })
  const sent: unknown[] = []
  let stopCalls = 0
  const chat = {
    messages: [] as never[],
    sendMessage: async (message: unknown) => {
      sent.push(message)
    },
    stop: async () => {
      stopCalls++
    }
  }
  const editor = {
    graph: {
      getNode: (id: string) =>
        id === 'board'
          ? {
              id,
              type: 'FRAME',
              name: 'Board',
              width: 320,
              height: 200,
              fills: [],
              parentId: null
            }
          : undefined
    },
    state: { currentPageId: 'page' },
    renderExportImage: async () => {
      markRenderStarted()
      return render
    }
  } as never
  const submission = useChatSubmission({
    chat: ref(chat),
    ensureChat: async () => chat,
    clearFailure: () => undefined,
    getEditor: () => editor,
    messages: ref({
      openSettings: 'Open settings',
      requestFailed: 'Request failed',
      visionUnavailable: 'Vision unavailable'
    }),
    reportError: () => undefined,
    openModelSettings: () => undefined
  })

  const pending = submission.submit({
    modelText: 'Use this board',
    displayText: 'Use this board',
    images: [],
    nodes: [],
    references: [],
    boardId: 'board'
  })
  await renderStarted

  submission.stop()
  expect(submission.busy.value).toBe(false)
  expect(stopCalls).toBe(1)
  releaseRender(new Uint8Array([1, 2, 3]))
  await pending

  expect(chat.messages).toHaveLength(0)
  expect(sent).toHaveLength(0)
})
