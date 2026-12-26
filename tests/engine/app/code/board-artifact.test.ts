import { describe, expect, test } from 'bun:test'

import { createEmptyScreenModel, SceneGraph, validateScreenModel } from '@open-pencil/scene-graph'

import { generateBoardHTMLArtifact } from '@/app/code/board-artifact'
import { createEditorStore } from '@/app/editor/session/create'

describe('board HTML artifact', () => {
  test('serializes only the selected board subtree', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, {
      name: 'Landing board',
      width: 640,
      height: 480
    })
    graph.createNode('TEXT', board.id, { name: 'Inside', text: 'Inside board' })
    graph.createNode('TEXT', page.id, { name: 'Freeform', text: 'Do not export' })
    const store = createEditorStore(graph)
    store.select([board.id])

    const artifact = await generateBoardHTMLArtifact(store)

    expect(artifact?.boardName).toBe('Landing board')
    expect(artifact?.target).toBe('html-css')
    expect(artifact?.content).toBe(artifact?.html)
    expect(artifact?.html).toContain('Inside board')
    expect(artifact?.html).not.toContain('Do not export')
  })

  test('exports named interface controls as usable HTML elements', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, {
      name: 'Interaction board',
      width: 640,
      height: 480
    })
    graph.createNode('RECTANGLE', board.id, { name: 'Button Submit', width: 120, height: 40 })
    graph.createNode('RECTANGLE', board.id, { name: 'Toggle Menu', width: 48, height: 24 })
    graph.createNode('RECTANGLE', board.id, { name: 'Input Search', width: 220, height: 40 })
    graph.createNode('RECTANGLE', board.id, {
      name: 'Select Country options: France|Italy|Spain',
      width: 180,
      height: 40
    })
    graph.createNode('RECTANGLE', board.id, { name: 'Link Docs', width: 100, height: 32 })
    const store = createEditorStore(graph)
    store.select([board.id])

    const artifact = await generateBoardHTMLArtifact(store)

    expect(artifact?.html).toContain('data-open-pencil-interactive="button"')
    expect(artifact?.html).toContain('data-open-pencil-interactive="toggle"')
    expect(artifact?.html).toContain('data-open-pencil-interactive="input"')
    expect(artifact?.html).toContain('data-open-pencil-interactive="select"')
    expect(artifact?.html).toContain('data-open-pencil-interactive="link"')
    expect(artifact?.html).toContain('<input')
    expect(artifact?.html).toContain('<select')
    expect(artifact?.html).toContain('value="France"')
    expect(artifact?.html).toContain('placeholder="Search"')
    expect(artifact?.html).toContain('aria-label="Submit"')
    expect(artifact?.html).toContain('aria-pressed="false"')
  })

  test('creates a multi-frame presentation runtime with explicit navigation targets', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const home = graph.createNode('FRAME', page.id, { name: 'Home', width: 640, height: 480 })
    const details = graph.createNode('FRAME', page.id, {
      name: 'Details',
      width: 640,
      height: 480
    })
    graph.createNode('RECTANGLE', home.id, { name: 'Button -> Details', width: 120, height: 40 })
    graph.createNode('TEXT', details.id, { name: 'Details title', text: 'Details page' })
    const store = createEditorStore(graph)
    store.select([home.id])

    const artifact = await generateBoardHTMLArtifact(store)

    expect(artifact?.presentationHtml).toContain('data-open-pencil-presentation="true"')
    expect(artifact?.presentationHtml).toContain('data-open-pencil-interactive')
    expect(artifact?.presentationHtml).not.toContain('data-open-pencil-target')
    expect(artifact?.presentationHtml).not.toContain('resolveFrame')
    expect(artifact?.presentationHtml).toContain('Details page')
    expect(artifact?.presentationHtml).toContain('open-pencil-preview-frame')
    expect(artifact?.presentationHtml).toContain('history.pushState')
    expect(artifact?.presentationHtml).toContain('op-runtime-status')
    expect(artifact?.presentationHtml).toContain('new Map')
    expect(artifact?.presentationHtml).toContain('Aucune interface disponible')
  })

  test('projects component variants per instance and snapshots them in prototype history', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Variants', width: 640, height: 480 })
    const innerSet = graph.createNode('COMPONENT_SET', page.id, { name: 'Inner' })
    const innerCurrent = graph.createNode('COMPONENT', innerSet.id, { name: 'Mode=Closed' })
    const innerExpanded = graph.createNode('COMPONENT', innerSet.id, { name: 'Mode=Open' })
    graph.createNode('TEXT', innerCurrent.id, { name: 'Closed content', text: 'Closed' })
    graph.createNode('TEXT', innerExpanded.id, { name: 'Expanded content', text: 'Expanded' })
    const outerSet = graph.createNode('COMPONENT_SET', page.id, { name: 'Sidebar' })
    const outerCurrent = graph.createNode('COMPONENT', outerSet.id, { name: 'State=Collapsed' })
    const outerExpanded = graph.createNode('COMPONENT', outerSet.id, { name: 'State=Expanded' })
    graph.createNode('TEXT', outerExpanded.id, {
      name: 'Expanded sidebar',
      text: 'Expanded sidebar'
    })
    const first = graph.createInstance(outerCurrent.id, board.id, { name: 'First sidebar' })
    const second = graph.createInstance(outerCurrent.id, board.id, { name: 'Second sidebar' })
    const firstNested = first
      ? graph.createInstance(innerCurrent.id, first.id, { name: 'Nested mode' })
      : null
    if (!first || !second || !firstNested) throw new Error('Expected component instances')

    const screenModel = createEmptyScreenModel()
    screenModel.interactions.push(
      {
        id: 'expand-first',
        sourceNodeId: first.id,
        trigger: { type: 'click' },
        action: {
          type: 'setComponentVariant',
          componentInstanceId: first.id,
          targetVariantId: outerExpanded.id
        },
        motion: { type: 'transition', preset: 'dissolve', durationMs: 180 }
      },
      {
        id: 'expand-second',
        sourceNodeId: second.id,
        trigger: { type: 'click' },
        action: {
          type: 'setComponentVariant',
          componentInstanceId: second.id,
          targetVariantId: outerExpanded.id
        }
      },
      {
        id: 'open-nested',
        sourceNodeId: firstNested.id,
        trigger: { type: 'click' },
        action: {
          type: 'setComponentVariant',
          componentInstanceId: firstNested.id,
          targetVariantId: innerExpanded.id
        }
      }
    )
    expect(validateScreenModel(screenModel, graph)).toEqual([])
    graph.setScreenModel(screenModel)
    const store = createEditorStore(graph)
    store.select([board.id])

    const artifact = await generateBoardHTMLArtifact(store)
    const presentation = artifact?.presentationHtml ?? ''

    for (const instance of [first, second, firstNested]) {
      const serializedInstanceAttrs = JSON.stringify(
        `data-open-pencil-node="${instance.id}" data-open-pencil-instance="true"`
      ).slice(1, -1)
      expect(presentation).toContain(serializedInstanceAttrs)
    }
    expect(presentation).toContain(`"${outerExpanded.id}":`)
    expect(presentation).toContain(`"${innerExpanded.id}":`)
    expect(presentation).toContain('variants: { ...activeVariants')
    expect(presentation).toContain('variants: { ...activeVariants, [action.componentInstanceId]')
    expect(presentation).toContain('"preset":"dissolve"')
    expect(graph.getNode(first.id)?.componentId).toBe(outerCurrent.id)
    expect(graph.getNode(second.id)?.componentId).toBe(outerCurrent.id)
    expect(graph.getNode(firstNested.id)?.componentId).toBe(innerCurrent.id)
  })

  test('starts on the first presentable Screen when earlier Screens have no visible frame', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const hiddenFrame = graph.createNode('FRAME', page.id, { name: 'Hidden', visible: false })
    const entryFrame = graph.createNode('FRAME', page.id, { name: 'Entry' })
    const screenModel = createEmptyScreenModel()
    screenModel.screens.push(
      {
        id: 'screen-empty',
        name: 'Empty',
        route: null,
        frameIds: [],
        defaultFrameId: null,
        states: []
      },
      {
        id: 'screen-hidden',
        name: 'Hidden',
        route: null,
        frameIds: [hiddenFrame.id],
        defaultFrameId: null,
        states: []
      },
      {
        id: 'screen-entry',
        name: 'Entry',
        route: null,
        frameIds: [entryFrame.id],
        defaultFrameId: null,
        states: []
      }
    )
    graph.setScreenModel(screenModel)
    const store = createEditorStore(graph)
    store.select([entryFrame.id])

    const artifact = await generateBoardHTMLArtifact(store)

    expect(artifact?.presentationHtml).toContain(
      `${JSON.stringify(entryFrame.id)},"screen-entry",[`
    )
  })

  test('uses canvas frame order when a Screen has no explicit default frame', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const firstInDocument = graph.createNode('FRAME', page.id, { name: 'First in document' })
    const firstAssociated = graph.createNode('FRAME', page.id, { name: 'First associated' })
    const screenModel = createEmptyScreenModel()
    screenModel.entryScreenId = 'ordered-screen'
    screenModel.screens.push({
      id: 'ordered-screen',
      name: 'Ordered Screen',
      route: null,
      frameIds: [firstAssociated.id, firstInDocument.id],
      defaultFrameId: null,
      states: []
    })
    graph.setScreenModel(screenModel)
    const store = createEditorStore(graph)
    store.select([firstAssociated.id])

    const artifact = await generateBoardHTMLArtifact(store)

    expect(artifact?.presentationHtml).toContain(
      `${JSON.stringify(firstInDocument.id)},"ordered-screen",[]`
    )
  })

  test('starts on the first visible root frame when no Screen is declared', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const firstFrame = graph.createNode('FRAME', page.id, { name: 'First' })
    const selectedFrame = graph.createNode('FRAME', page.id, { name: 'Selected' })
    const store = createEditorStore(graph)
    store.select([selectedFrame.id])

    const artifact = await generateBoardHTMLArtifact(store)

    expect(artifact?.presentationHtml).toContain(`${JSON.stringify(firstFrame.id)},null,[]`)
  })

  test('presentation routes by Screen IDs and leaves name-based targets inert', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const homeDefault = graph.createNode('FRAME', page.id, {
      name: 'Home compact',
      width: 640,
      height: 480
    })
    const homeWide = graph.createNode('FRAME', page.id, {
      name: 'Home wide',
      width: 960,
      height: 640
    })
    const dashboard = graph.createNode('FRAME', page.id, {
      name: 'Dashboard',
      width: 640,
      height: 480
    })
    const dialog = graph.createNode('FRAME', page.id, { name: 'Dialog', width: 360, height: 240 })
    const explicitButton = graph.createNode('RECTANGLE', homeDefault.id, {
      name: 'Button -> Legacy Destination',
      width: 120,
      height: 40
    })
    const openDialogButton = graph.createNode('RECTANGLE', homeDefault.id, {
      name: 'Plain shape',
      width: 120,
      height: 40
    })
    const closeDialogButton = graph.createNode('RECTANGLE', dialog.id, {
      name: 'Close dialog',
      width: 80,
      height: 32
    })
    const backButton = graph.createNode('RECTANGLE', dashboard.id, {
      name: 'Back control',
      width: 80,
      height: 32
    })
    const screenModel = createEmptyScreenModel()
    screenModel.entryScreenId = 'screen-home'
    screenModel.screens.push(
      {
        id: 'screen-home',
        name: 'Home',
        route: '/',
        frameIds: [homeWide.id, homeDefault.id],
        defaultFrameId: homeDefault.id,
        states: []
      },
      {
        id: 'screen-dashboard',
        name: 'Dashboard',
        route: '/dashboard',
        frameIds: [dashboard.id],
        defaultFrameId: null,
        states: []
      },
      {
        id: 'screen-dialog',
        name: 'Dialog',
        route: null,
        frameIds: [dialog.id],
        defaultFrameId: dialog.id,
        states: []
      }
    )
    screenModel.interactions.push(
      {
        id: 'navigate-explicit',
        sourceNodeId: explicitButton.id,
        trigger: { type: 'click' },
        action: { type: 'navigate', targetScreenId: 'screen-dashboard' },
        motion: { type: 'transition', preset: 'dissolve', durationMs: 300 }
      },
      {
        id: 'open-dialog',
        sourceNodeId: openDialogButton.id,
        trigger: { type: 'click' },
        action: { type: 'openOverlay', targetScreenId: 'screen-dialog' }
      },
      {
        id: 'close-dialog',
        sourceNodeId: closeDialogButton.id,
        trigger: { type: 'click' },
        action: { type: 'closeOverlay' }
      },
      {
        id: 'back-dashboard',
        sourceNodeId: backButton.id,
        trigger: { type: 'click' },
        action: { type: 'back' }
      }
    )
    graph.setScreenModel(screenModel)
    const store = createEditorStore(graph)
    store.select([homeDefault.id])

    const artifact = await generateBoardHTMLArtifact(store)
    const presentation = artifact?.presentationHtml ?? ''

    const escapedSourceAttribute = JSON.stringify(
      `data-open-pencil-node="${explicitButton.id}"`
    ).slice(1, -1)
    expect(presentation).toContain(escapedSourceAttribute)
    expect(presentation).not.toContain('data-open-pencil-target')
    expect(presentation).not.toContain('resolveFrame')
    expect(presentation).toContain(`"targetScreenId":"screen-dashboard"`)
    expect(presentation).toContain(`"type":"openOverlay","targetScreenId":"screen-dialog"`)
    expect(presentation).toContain(`"type":"closeOverlay"`)
    expect(presentation).toContain(`"type":"back"`)
    expect(presentation).toContain(`${JSON.stringify(homeDefault.id)},"screen-home",[]`)
    expect(presentation).toContain('data-open-pencil-close-overlay')
    expect(presentation).toContain('event.key === "Escape"')
    expect(presentation).toContain('data-open-pencil-transition="dissolve"')
    expect(presentation).toContain('"durationMs":300')
    expect(presentation).toMatch(/--op-motion-duration:\$\{duration\}ms/)
    expect(presentation).toContain('@keyframes op-dissolve')
    expect(presentation).toContain('event.source !== window.parent')
  })

  test('announces unsupported model references through the preview live region', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const home = graph.createNode('FRAME', page.id, { name: 'Home', width: 640, height: 480 })
    const model = createEmptyScreenModel()
    model.entryScreenId = 'missing-screen'
    model.interactions.push({
      id: 'orphaned-interaction',
      sourceNodeId: 'missing-node',
      trigger: { type: 'click' },
      action: { type: 'navigate', targetScreenId: 'missing-screen' }
    })
    graph.setScreenModel(model)
    const store = createEditorStore(graph)
    store.select([home.id])

    const artifact = await generateBoardHTMLArtifact(store)

    expect(artifact?.presentationHtml).toContain('setAttribute("aria-live", "polite")')
    expect(artifact?.presentationHtml).toContain('Interaction source node does not exist.')
    expect(artifact?.presentationHtml).toContain('Entry Screen does not exist.')
    expect(artifact?.presentationHtml).toContain('Interaction target Screen does not exist.')
  })

  test('keeps matching interface content in the presentation without injecting a demo shell', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Web app', width: 1200, height: 900 })
    graph.createNode('TEXT', board.id, { name: 'Workspace title', text: 'Acme Studio' })
    graph.createNode('TEXT', board.id, { name: 'Messages label', text: 'Messages 3' })
    graph.createNode('TEXT', board.id, { name: 'Saved label', text: 'Éléments enregistrés' })
    const store = createEditorStore(graph)
    store.select([board.id])

    const artifact = await generateBoardHTMLArtifact(store)

    expect(artifact?.presentationHtml).toContain('Acme Studio')
    expect(artifact?.presentationHtml).toContain('Messages 3')
    expect(artifact?.presentationHtml).toContain('Éléments enregistrés')
    expect(artifact?.presentationHtml).not.toContain('op-demo-slack')
    expect(artifact?.presentationHtml).not.toContain('data-demo-open-messages')
  })

  test('can export a specific nested interface frame', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, {
      name: 'Project shell',
      width: 1200,
      height: 800
    })
    const interfaceFrame = graph.createNode('FRAME', board.id, {
      name: 'Settings screen',
      width: 600,
      height: 400
    })
    graph.createNode('TEXT', interfaceFrame.id, { name: 'Title', text: 'Settings' })
    const store = createEditorStore(graph)
    store.select([board.id])

    const artifact = await generateBoardHTMLArtifact(store, interfaceFrame.id)

    expect(artifact?.boardId).toBe(interfaceFrame.id)
    expect(artifact?.boardName).toBe('Settings screen')
    expect(artifact?.html).toContain('Settings')
    expect(artifact?.html).not.toContain('Project shell')
  })

  test('paints a text fill on the glyphs only and keeps strokes', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const board = graph.createNode('FRAME', page.id, { name: 'Board', width: 400, height: 300 })
    const black = { r: 0, g: 0, b: 0, a: 1 }
    graph.createNode('TEXT', board.id, {
      name: 'Title',
      text: 'Hello',
      textAlignHorizontal: 'CENTER',
      fills: [{ type: 'SOLID', color: black, opacity: 1, visible: true }]
    })
    graph.createNode('RECTANGLE', board.id, {
      name: 'Card',
      strokes: [{ color: black, weight: 2, opacity: 1, visible: true, align: 'INSIDE' }]
    })

    const artifact = await generateBoardHTMLArtifact(createEditorStore(graph), board.id)
    const text = /<span[^>]*style="([^"]*)"[^>]*>Hello/.exec(artifact.html)?.[1] ?? ''

    expect(text).toContain('color:')
    expect(text).toContain('text-align:center')
    expect(text).not.toContain('background')
    expect(artifact.html).toContain('box-shadow:inset 0 0 0 2px')
  })

  test('keeps the screen background, shapes, gradients, pictures, and typable fields', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const solid = (r: number, g: number, b: number) =>
      ({ type: 'SOLID', color: { r, g, b, a: 1 }, opacity: 1, visible: true }) as const
    const board = graph.createNode('FRAME', page.id, {
      name: 'Board',
      width: 390,
      height: 844,
      fills: [solid(0, 0, 0)]
    })
    graph.images.set('photo', new Uint8Array([0xff, 0xd8, 0xff]))
    for (const name of ['Photo', 'Photo again']) {
      graph.createNode('RECTANGLE', board.id, {
        name,
        fills: [{ ...solid(0, 0, 0), type: 'IMAGE', imageHash: 'photo' }]
      })
    }
    graph.createNode('ELLIPSE', board.id, { name: 'Dot', fills: [solid(1, 0, 0)] })
    graph.createNode('RECTANGLE', board.id, {
      name: 'Banner',
      fills: [
        {
          ...solid(0, 0, 0),
          type: 'GRADIENT_LINEAR',
          gradientStops: [
            { position: 0, color: { r: 1, g: 0, b: 0, a: 1 } },
            { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } }
          ],
          gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 }
        }
      ]
    })
    const field = graph.createNode('FRAME', board.id, {
      name: 'Input Email',
      width: 300,
      height: 40
    })
    graph.createNode('TEXT', field.id, { name: 'Hint', text: 'you@example.com', x: 12 })

    const artifact = await generateBoardHTMLArtifact(createEditorStore(graph), board.id)
    const html = artifact?.html ?? ''

    expect(html).toMatch(/<main[^>]*background:rgba?\(0, ?0, ?0/)
    expect(html.match(/data:image\/jpeg;base64/g)).toHaveLength(1)
    expect(html).toContain('<ellipse')
    // The canvas starts a linear gradient at the far end of its transform axis.
    expect(html).toMatch(/<linearGradient[^>]*x1="100%"[^>]*x2="0%"/)
    expect(html).toContain('placeholder="you@example.com"')
    expect(artifact?.presentationHtml).toContain('fitStage')
  })
})
