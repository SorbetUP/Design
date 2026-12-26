import { expect, test, type Page } from '@playwright/test'

import type { ScreenModel } from '@open-pencil/scene-graph'

import { CanvasHelper } from '#tests/helpers/canvas'
import { propertySection } from '#tests/helpers/properties'

let page: Page
let canvas: CanvasHelper
let ids: {
  pageId: string
  firstFrameId: string
  secondFrameId: string
  thirdFrameId: string
  sourceNodeId: string
}

async function modelSnapshot(): Promise<ScreenModel> {
  return page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    return structuredClone(store.graph.screenModel) as ScreenModel
  })
}

async function selectNode(id: string) {
  await page.evaluate((nodeId) => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.select([nodeId])
  }, id)
  await canvas.waitForRender()
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
  await page.goto('/editor')
  canvas = new CanvasHelper(page)
  await canvas.waitForInit()
  ids = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const pageId = store.state.currentPageId
    const first = store.graph.createNode('FRAME', pageId, {
      name: 'Login',
      width: 360,
      height: 640
    })
    const second = store.graph.createNode('FRAME', pageId, {
      name: 'Dashboard',
      x: 420,
      width: 360,
      height: 640
    })
    const third = store.graph.createNode('FRAME', pageId, {
      name: 'Login empty',
      x: 840,
      width: 360,
      height: 640
    })
    const button = store.graph.createNode('RECTANGLE', first.id, {
      name: 'Continue',
      width: 180,
      height: 44
    })
    store.select([button.id])
    return {
      pageId,
      firstFrameId: first.id,
      secondFrameId: second.id,
      thirdFrameId: third.id,
      sourceNodeId: button.id
    }
  })
  await canvas.waitForRender()
})

test.afterAll(async () => {
  await page.close()
})

test('Develop preview runs Screen navigation, overlays, and back actions', async () => {
  const runtimeIds = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const pageId = store.state.currentPageId
    const home = store.graph.createNode('FRAME', pageId, {
      name: 'Runtime home',
      width: 360,
      height: 640
    })
    const dashboard = store.graph.createNode('FRAME', pageId, {
      name: 'Runtime dashboard',
      x: 420,
      width: 360,
      height: 640
    })
    const dialog = store.graph.createNode('FRAME', pageId, {
      name: 'Runtime dialog',
      x: 840,
      width: 300,
      height: 240
    })
    const emptyState = store.graph.createNode('FRAME', pageId, {
      name: 'Runtime home empty',
      x: 1260,
      width: 360,
      height: 640
    })
    const hiddenState = store.graph.createNode('FRAME', pageId, {
      name: 'Runtime home hidden',
      x: 1680,
      width: 360,
      height: 640,
      visible: false
    })
    const navigate = store.graph.createNode('RECTANGLE', home.id, {
      name: 'Button -> Runtime dashboard',
      width: 180,
      height: 44
    })
    const openDialog = store.graph.createNode('RECTANGLE', home.id, {
      name: 'Open dialog',
      y: 60,
      width: 180,
      height: 44
    })
    const showEmptyState = store.graph.createNode('RECTANGLE', home.id, {
      name: 'Show empty state',
      y: 120,
      width: 180,
      height: 44
    })
    const showHiddenState = store.graph.createNode('RECTANGLE', home.id, {
      name: 'Show hidden state',
      y: 180,
      width: 180,
      height: 44
    })
    const showInvalidState = store.graph.createNode('RECTANGLE', home.id, {
      name: 'Show invalid state',
      y: 240,
      width: 180,
      height: 44
    })
    const back = store.graph.createNode('RECTANGLE', dashboard.id, {
      name: 'Back',
      width: 100,
      height: 40
    })
    const navigateHome = store.graph.createNode('RECTANGLE', dashboard.id, {
      name: 'Return home',
      y: 50,
      width: 140,
      height: 40
    })
    const close = store.graph.createNode('RECTANGLE', dialog.id, {
      name: 'Close dialog',
      width: 100,
      height: 40
    })
    const model: ScreenModel = {
      version: 3,
      entryScreenId: 'runtime-home',
      screens: [
        {
          id: 'runtime-home',
          name: 'Runtime home',
          route: null,
          frameIds: [home.id, emptyState.id, hiddenState.id],
          defaultFrameId: home.id,
          states: [
            { id: 'runtime-empty-state', name: 'Empty', frameId: emptyState.id },
            { id: 'runtime-hidden-state', name: 'Hidden', frameId: hiddenState.id },
            { id: 'runtime-invalid-state', name: 'Invalid', frameId: dashboard.id }
          ]
        },
        {
          id: 'runtime-dashboard',
          name: 'Runtime dashboard',
          route: null,
          frameIds: [dashboard.id],
          defaultFrameId: dashboard.id,
          states: []
        },
        {
          id: 'runtime-dialog',
          name: 'Runtime dialog',
          route: null,
          frameIds: [dialog.id],
          defaultFrameId: dialog.id,
          states: []
        }
      ],
      interactions: [
        {
          id: 'runtime-navigate',
          sourceNodeId: navigate.id,
          trigger: { type: 'click' },
          action: { type: 'navigate', targetScreenId: 'runtime-dashboard' }
        },
        {
          id: 'runtime-overlay',
          sourceNodeId: openDialog.id,
          trigger: { type: 'click' },
          action: { type: 'openOverlay', targetScreenId: 'runtime-dialog' }
        },
        {
          id: 'runtime-set-state',
          sourceNodeId: showEmptyState.id,
          trigger: { type: 'click' },
          action: {
            type: 'setScreenState',
            targetScreenId: 'runtime-home',
            targetStateId: 'runtime-empty-state'
          }
        },
        {
          id: 'runtime-hidden-state-action',
          sourceNodeId: showHiddenState.id,
          trigger: { type: 'click' },
          action: {
            type: 'setScreenState',
            targetScreenId: 'runtime-home',
            targetStateId: 'runtime-hidden-state'
          }
        },
        {
          id: 'runtime-invalid-state-action',
          sourceNodeId: showInvalidState.id,
          trigger: { type: 'click' },
          action: {
            type: 'setScreenState',
            targetScreenId: 'runtime-home',
            targetStateId: 'runtime-invalid-state'
          }
        },
        {
          id: 'runtime-back',
          sourceNodeId: back.id,
          trigger: { type: 'click' },
          action: { type: 'back' }
        },
        {
          id: 'runtime-dashboard-home',
          sourceNodeId: navigateHome.id,
          trigger: { type: 'click' },
          action: { type: 'navigate', targetScreenId: 'runtime-home' }
        },
        {
          id: 'runtime-close',
          sourceNodeId: close.id,
          trigger: { type: 'click' },
          action: { type: 'closeOverlay' }
        }
      ],
      codeBindings: []
    }
    store.graph.setScreenModel(model)
    store.select([home.id])
    return {
      homeId: home.id,
      emptyStateFrameId: emptyState.id,
      dashboardId: dashboard.id,
      navigateId: navigate.id,
      showEmptyStateId: showEmptyState.id,
      showHiddenStateId: showHiddenState.id,
      showInvalidStateId: showInvalidState.id,
      openDialogId: openDialog.id,
      backId: back.id,
      navigateHomeId: navigateHome.id
    }
  })
  await canvas.waitForRender()
  await page.getByTestId('workspace-mode-develop').click()
  const preview = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await expect(preview.locator('#open-pencil-frame-select option')).toHaveCount(8)
  await page.evaluate((frameId) => {
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-test-id="preview-viewport"] iframe'
    )
    iframe?.contentWindow?.postMessage({ type: 'open-pencil-select-frame', frameId }, '*')
  }, runtimeIds.homeId)
  await expect(preview.locator(`[data-open-pencil-board="${runtimeIds.homeId}"]`)).toBeVisible()

  await preview.locator(`[data-open-pencil-node="${runtimeIds.openDialogId}"]`).click()
  await expect(preview.getByRole('dialog', { name: 'Runtime dialog' })).toBeVisible()
  await preview.getByRole('button', { name: 'Fermer' }).click()
  await expect(preview.getByRole('dialog')).toHaveCount(0)

  await preview.locator(`[data-open-pencil-node="${runtimeIds.showEmptyStateId}"]`).click()
  await expect(
    preview.locator(`[data-open-pencil-board="${runtimeIds.emptyStateFrameId}"]`)
  ).toBeVisible()
  await expect(preview.locator('[aria-live="polite"]')).toContainText('État Empty de Runtime home')
  await preview.locator('body').evaluate((body) => body.ownerDocument.defaultView?.history.back())
  await expect(preview.locator(`[data-open-pencil-board="${runtimeIds.homeId}"]`)).toBeVisible()
  await preview.locator(`[data-open-pencil-node="${runtimeIds.showHiddenStateId}"]`).click()
  await expect(preview.locator(`[data-open-pencil-board="${runtimeIds.homeId}"]`)).toBeVisible()
  await expect(preview.locator('[aria-live="polite"]')).toContainText('Frame d’état indisponible')
  await preview.locator(`[data-open-pencil-node="${runtimeIds.showInvalidStateId}"]`).click()
  await expect(preview.locator(`[data-open-pencil-board="${runtimeIds.homeId}"]`)).toBeVisible()
  await expect(preview.locator('[aria-live="polite"]')).toContainText('Frame d’état indisponible')

  await preview.locator(`[data-open-pencil-node="${runtimeIds.navigateId}"]`).click()
  await expect(
    preview.locator(`[data-open-pencil-board="${runtimeIds.dashboardId}"]`)
  ).toBeVisible()
  await preview.locator('body').evaluate((body) => body.ownerDocument.defaultView?.history.back())
  await expect(preview.locator(`[data-open-pencil-board="${runtimeIds.homeId}"]`)).toBeVisible()
  await preview.locator(`[data-open-pencil-node="${runtimeIds.navigateId}"]`).click()
  await expect(
    preview.locator(`[data-open-pencil-board="${runtimeIds.dashboardId}"]`)
  ).toBeVisible()
  await preview.locator(`[data-open-pencil-node="${runtimeIds.backId}"]`).click()
  await expect(preview.locator(`[data-open-pencil-board="${runtimeIds.homeId}"]`)).toBeVisible()
  await page.evaluate((frameId) => {
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-test-id="preview-viewport"] iframe'
    )
    iframe?.contentWindow?.postMessage({ type: 'open-pencil-select-frame', frameId }, '*')
  }, runtimeIds.dashboardId)
  await expect(
    preview.locator(`[data-open-pencil-board="${runtimeIds.dashboardId}"]`)
  ).toBeVisible()
  await preview.locator(`[data-open-pencil-node="${runtimeIds.navigateHomeId}"]`).click()
  await expect(preview.locator(`[data-open-pencil-board="${runtimeIds.homeId}"]`)).toBeVisible()
  await preview.locator('body').evaluate((body) => body.ownerDocument.defaultView?.history.back())
  await expect(
    preview.locator(`[data-open-pencil-board="${runtimeIds.dashboardId}"]`)
  ).toBeVisible()
  await page.getByTestId('workspace-mode-design').click()
  await page.getByTestId('properties-tab-design').click()
})

test('Develop preview switches variants per instance and restores variant history', async () => {
  const variantIds = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const pageId = store.state.currentPageId
    const board = store.graph.createNode('FRAME', pageId, {
      name: 'Variant prototype',
      width: 640,
      height: 480
    })
    const sidebarSet = store.graph.createNode('COMPONENT_SET', pageId, { name: 'Sidebar' })
    const collapsed = store.graph.createNode('COMPONENT', sidebarSet.id, {
      name: 'State=Collapsed'
    })
    const expanded = store.graph.createNode('COMPONENT', sidebarSet.id, { name: 'State=Expanded' })
    const empty = store.graph.createNode('COMPONENT', sidebarSet.id, { name: 'State=Empty' })
    const modeSet = store.graph.createNode('COMPONENT_SET', pageId, { name: 'Nested mode' })
    const closed = store.graph.createNode('COMPONENT', modeSet.id, { name: 'Mode=Closed' })
    const open = store.graph.createNode('COMPONENT', modeSet.id, { name: 'Mode=Open' })
    store.graph.createNode('TEXT', collapsed.id, { name: 'First closed', text: 'First closed' })
    store.graph.createNode('RECTANGLE', collapsed.id, {
      name: 'Button Expand first',
      x: 120,
      y: 80,
      width: 120,
      height: 40
    })
    store.graph.createNode('TEXT', expanded.id, { name: 'First expanded', text: 'First expanded' })
    store.graph.createNode('TEXT', closed.id, { name: 'Nested closed', text: 'Nested closed' })
    store.graph.createNode('TEXT', open.id, { name: 'Nested open', text: 'Nested open' })
    const first = store.graph.createInstance(collapsed.id, board.id, { name: 'First sidebar' })
    const second = store.graph.createInstance(collapsed.id, board.id, {
      name: 'Second sidebar',
      x: 260
    })
    const nested = first
      ? store.graph.createInstance(closed.id, first.id, { name: 'Nested mode' })
      : null
    if (!first || !second || !nested) throw new Error('Expected component instances')
    const firstTriggerId = first.childIds
      .map((id) => store.graph.getNode(id))
      .find((node) => node?.name === 'Button Expand first')?.id
    const secondTriggerId = second.childIds
      .map((id) => store.graph.getNode(id))
      .find((node) => node?.name === 'Button Expand first')?.id
    if (!firstTriggerId || !secondTriggerId) throw new Error('Expected instance-local controls')

    store.graph.setScreenModel({
      version: 3,
      entryScreenId: 'variant-home',
      screens: [
        {
          id: 'variant-home',
          name: 'Variant prototype',
          route: null,
          frameIds: [board.id],
          defaultFrameId: board.id,
          states: []
        }
      ],
      interactions: [
        {
          id: 'variant-first',
          sourceNodeId: firstTriggerId,
          trigger: { type: 'click' },
          action: {
            type: 'setComponentVariant',
            componentInstanceId: first.id,
            targetVariantId: expanded.id
          },
          motion: { type: 'transition', preset: 'dissolve', durationMs: 180 }
        },
        {
          id: 'variant-second',
          sourceNodeId: secondTriggerId,
          trigger: { type: 'click' },
          action: {
            type: 'setComponentVariant',
            componentInstanceId: second.id,
            targetVariantId: empty.id
          }
        },
        {
          id: 'variant-nested',
          sourceNodeId: nested.id,
          trigger: { type: 'click' },
          action: {
            type: 'setComponentVariant',
            componentInstanceId: nested.id,
            targetVariantId: open.id
          }
        }
      ],
      codeBindings: []
    })
    store.select([board.id])
    return {
      boardId: board.id,
      firstId: first.id,
      secondId: second.id,
      nestedId: nested.id,
      firstTriggerId,
      secondTriggerId,
      collapsedId: collapsed.id,
      closedId: closed.id
    }
  })
  await canvas.waitForRender()
  await page.getByTestId('workspace-mode-develop').click()
  const preview = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await page.evaluate((frameId) => {
    const iframe = document.querySelector<HTMLIFrameElement>(
      '[data-test-id="preview-viewport"] iframe'
    )
    iframe?.contentWindow?.postMessage({ type: 'open-pencil-select-frame', frameId }, '*')
  }, variantIds.boardId)
  const first = preview.locator(`[data-open-pencil-node="${variantIds.firstId}"]`)
  const second = preview.locator(`[data-open-pencil-node="${variantIds.secondId}"]`)
  const nested = preview.locator(`[data-open-pencil-node="${variantIds.nestedId}"]`)
  await expect(first).toContainText('First closed')
  await expect(second).toContainText('First closed')
  await expect(nested).toContainText('Nested closed')

  await nested.click()
  await expect(nested).toContainText('Nested open')
  await preview.locator('body').evaluate((body) => body.ownerDocument.defaultView?.history.back())
  await expect(nested).toContainText('Nested closed')
  await preview
    .locator('body')
    .evaluate((body) => body.ownerDocument.defaultView?.history.forward())
  await expect(nested).toContainText('Nested open')

  await preview.locator(`[data-open-pencil-node="${variantIds.firstTriggerId}"]`).click()
  await expect(first).toContainText('First expanded')
  await expect(first).toHaveAttribute('data-open-pencil-transition', 'dissolve')
  await expect(first.locator('xpath=ancestor::*[@data-open-pencil-board][1]')).not.toHaveAttribute(
    'data-open-pencil-transition',
    'dissolve'
  )
  await expect(second).toContainText('First closed')
  await preview.locator('body').evaluate((body) => body.ownerDocument.defaultView?.history.back())
  await expect(first).toContainText('First closed')
  await preview
    .locator('body')
    .evaluate((body) => body.ownerDocument.defaultView?.history.forward())
  await expect(first).toContainText('First expanded')
  await preview.locator(`[data-open-pencil-node="${variantIds.secondTriggerId}"]`).click()
  await expect(second).toBeEmpty()
  await expect(first).toContainText('First expanded')
  await preview.locator('body').evaluate((body) => body.ownerDocument.defaultView?.history.back())
  await expect(second).toContainText('First closed')
  await preview
    .locator('body')
    .evaluate((body) => body.ownerDocument.defaultView?.history.forward())
  await expect(second).toBeEmpty()

  const sourceStillUsesOriginalVariants = await page.evaluate(({ firstId, secondId, nestedId }) => {
    const graph = window.openPencil?.getStore?.()?.graph
    return [
      graph?.getNode(firstId)?.componentId,
      graph?.getNode(secondId)?.componentId,
      graph?.getNode(nestedId)?.componentId
    ]
  }, variantIds)
  expect(sourceStillUsesOriginalVariants).toEqual([
    variantIds.collapsedId,
    variantIds.collapsedId,
    variantIds.closedId
  ])
  await page.getByTestId('workspace-mode-design').click()
  await page.getByTestId('properties-tab-design').click()
})

test('authors Screens, frame assignment, bindings, selectable states, and click interactions', async () => {
  await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.graph.setScreenModel({
      version: 3,
      entryScreenId: null,
      screens: [],
      interactions: [],
      codeBindings: []
    })
  })
  await selectNode(ids.firstFrameId)
  await page.getByRole('button', { name: 'Ouvrir le panneau Design' }).click()
  const section = propertySection(page, 'Screens & interactions')
  await expect(section).toBeVisible()

  await section.getByRole('button', { name: 'Create Screen' }).click()
  await section.getByRole('textbox', { name: 'Screen name' }).fill('Authentication')
  await section.getByRole('textbox', { name: 'Screen name' }).press('Enter')
  await selectNode(ids.firstFrameId)
  await section.getByText('Selected node code binding').click()
  await section
    .getByRole('textbox', { name: 'Design node source file binding' })
    .fill('src/screens/Login.tsx')
  await section.getByRole('textbox', { name: 'Design node source file binding' }).press('Enter')
  await section
    .getByRole('textbox', { name: 'Design node source symbol binding' })
    .fill('LoginScreen')
  await section.getByRole('textbox', { name: 'Design node source symbol binding' }).press('Enter')
  await section
    .getByRole('textbox', { name: 'Design node runtime selector binding' })
    .fill('[data-op-node="login"]')
  await section
    .getByRole('textbox', { name: 'Design node runtime selector binding' })
    .press('Enter')
  await section.getByRole('textbox', { name: 'Screen route' }).fill('/login')
  await section.getByRole('textbox', { name: 'Screen route' }).press('Enter')
  await section.getByRole('textbox', { name: 'Screen source file binding' }).fill('src/Login.vue')
  await section.getByRole('textbox', { name: 'Screen source file binding' }).press('Enter')
  await section.getByRole('textbox', { name: 'Screen source symbol binding' }).fill('LoginScreen')
  await section.getByRole('textbox', { name: 'Screen source symbol binding' }).press('Enter')

  await selectNode(ids.firstFrameId)
  await section.getByRole('button', { name: 'Assign selected frame' }).click()
  await section.getByRole('textbox', { name: 'New state name' }).fill('Default')
  await section
    .getByRole('combobox', { name: 'Frame for new state' })
    .selectOption(ids.firstFrameId)
  await section.getByRole('button', { name: 'Add state' }).click()
  await selectNode(ids.thirdFrameId)
  await section.getByRole('button', { name: 'Assign selected frame' }).click()
  await section.getByRole('textbox', { name: 'New state name' }).fill('Empty')
  await section
    .getByRole('combobox', { name: 'Frame for new state' })
    .selectOption(ids.thirdFrameId)
  await section.getByRole('button', { name: 'Add state' }).click()

  await section.getByRole('button', { name: 'Create Screen' }).click()
  await section.getByRole('textbox', { name: 'Screen name' }).fill('Dashboard')
  await section.getByRole('textbox', { name: 'Screen name' }).press('Enter')
  await selectNode(ids.secondFrameId)
  await section.getByRole('button', { name: 'Assign selected frame' }).click()
  await section.getByRole('radio', { name: 'Set Dashboard as entry Screen' }).check()

  await selectNode(ids.sourceNodeId)
  await section.getByRole('button', { name: 'Add click interaction' }).click()
  const action = section.getByRole('combobox', { name: /^Action for interaction/ })
  await action.selectOption('setScreenState')
  await section
    .getByRole('combobox', { name: /^Destination for interaction/ })
    .selectOption({ label: 'Authentication' })
  await section
    .getByRole('combobox', { name: /^Destination state for interaction/ })
    .selectOption({ label: 'Empty' })
  await section.getByRole('combobox', { name: /^Motion for interaction/ }).selectOption('dissolve')
  await section.getByRole('spinbutton', { name: /^Motion duration for interaction/ }).fill('300')
  await section.getByRole('spinbutton', { name: /^Motion duration for interaction/ }).press('Tab')
  await canvas.waitForRender()

  const model = await modelSnapshot()
  const dashboard = model.screens.find((screen) => screen.name === 'Dashboard')
  const authentication = model.screens.find((screen) => screen.name === 'Authentication')
  expect(dashboard).toBeDefined()
  expect(authentication).toBeDefined()
  expect(model.entryScreenId).toBe(dashboard?.id)
  expect(model.screens).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: 'Authentication',
        route: '/login',
        frameIds: [ids.firstFrameId, ids.thirdFrameId],
        states: [
          expect.objectContaining({ name: 'Default', frameId: ids.firstFrameId }),
          expect.objectContaining({ name: 'Empty', frameId: ids.thirdFrameId })
        ],
        appBinding: expect.objectContaining({ sourceFile: 'src/Login.vue', symbol: 'LoginScreen' })
      }),
      expect.objectContaining({ name: 'Dashboard', frameIds: [ids.secondFrameId] })
    ])
  )
  expect(model.interactions).toEqual([
    expect.objectContaining({
      sourceNodeId: ids.sourceNodeId,
      trigger: { type: 'click' },
      action: {
        type: 'setScreenState',
        targetScreenId: authentication?.id,
        targetStateId: authentication?.states.find((state) => state.name === 'Empty')?.id
      },
      motion: { type: 'transition', preset: 'dissolve', durationMs: 300 }
    })
  ])
  expect(model.codeBindings).toEqual([
    expect.objectContaining({
      designNodeId: ids.firstFrameId,
      sourceFile: 'src/screens/Login.tsx',
      symbol: 'LoginScreen',
      runtimeSelector: '[data-op-node="login"]'
    })
  ])

  await section
    .getByRole('combobox', { name: 'Selected Screen' })
    .selectOption(authentication?.id ?? '')
  const screenName = section.getByRole('textbox', { name: 'Screen name' })
  await screenName.fill('Authentication draft')
  await screenName.press('Enter')
  await expect
    .poll(
      async () =>
        (await modelSnapshot()).screens.find((screen) => screen.id === authentication?.id)?.name
    )
    .toBe('Authentication draft')
  await page.evaluate(() => {
    const store = window.openPencil?.getStore?.() as { undo?: { undo: () => void } } | undefined
    store?.undo?.undo()
  })
  await expect
    .poll(
      async () =>
        (await modelSnapshot()).screens.find((screen) => screen.id === authentication?.id)?.name
    )
    .toBe('Authentication')

  await expect(page.getByTestId('screen-interaction-wires')).toBeVisible()
  await selectNode(ids.secondFrameId)
  const wire = page.locator(`[data-interaction-hit-target="${model.interactions[0]?.id}"]`)
  const initialPath = await wire.getAttribute('d')
  await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.state.panX += 73
    store.state.panY += 41
    store.state.zoom *= 1.2
  })
  await expect.poll(() => wire.getAttribute('d')).not.toBe(initialPath)
  await page
    .locator(`[data-interaction-hit-target="${model.interactions[0]?.id}"]`)
    .click({ force: true })
  await expect
    .poll(() =>
      page.evaluate(() => [...(window.openPencil?.getStore?.()?.state.selectedIds ?? [])])
    )
    .toEqual([ids.sourceNodeId])
  await expect(
    page.locator(`[data-interaction-id="${model.interactions[0]?.id}"]`)
  ).toHaveAttribute('data-selected', 'true')

  await page.evaluate((id) => {
    window.openPencil?.getStore?.()?.graph.updateNode(id, { visible: false })
  }, ids.sourceNodeId)
  await expect(page.getByTestId('screen-interaction-wires')).toHaveCount(0)
  await page.evaluate((id) => {
    window.openPencil?.getStore?.()?.graph.updateNode(id, { visible: true })
  }, ids.sourceNodeId)
  await expect(page.getByTestId('screen-interaction-wires')).toBeVisible()
  await page.evaluate((id) => {
    window.openPencil?.getStore?.()?.graph.updateNode(id, { visible: false })
  }, ids.firstFrameId)
  await expect(page.getByTestId('screen-interaction-wires')).toHaveCount(0)
  await page.evaluate((id) => {
    window.openPencil?.getStore?.()?.graph.updateNode(id, { visible: true })
  }, ids.firstFrameId)
  await expect(page.getByTestId('screen-interaction-wires')).toBeVisible()

  if (!authentication) throw new Error('Authentication Screen was not created')
  const remoteFrameId = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const remotePage = store.graph.addPage('Remote state page')
    const remoteFrame = store.graph.createNode('FRAME', remotePage.id, { name: 'Remote state' })
    store.select([remoteFrame.id])
    return remoteFrame.id
  })
  await canvas.waitForRender()
  expect(await page.evaluate(() => window.openPencil?.getStore?.()?.state.currentPageId)).toBe(
    ids.pageId
  )
  await section.getByRole('combobox', { name: 'Selected Screen' }).selectOption(authentication.id)
  await section.getByRole('button', { name: 'Assign selected frame' }).click()
  await section.getByRole('textbox', { name: 'New state name' }).fill('External')
  await section.getByRole('combobox', { name: 'Frame for new state' }).selectOption(remoteFrameId)
  await section.getByRole('button', { name: 'Add state' }).click()
  await selectNode(ids.sourceNodeId)
  await section
    .getByRole('combobox', { name: /^Destination state for interaction/ })
    .selectOption({ label: 'External' })
  await expect(page.getByTestId('screen-interaction-wires')).toHaveCount(0)

  await section.getByRole('button', { name: 'Delete state External' }).click()
  const afterStateDelete = await modelSnapshot()
  expect(afterStateDelete.interactions).toHaveLength(0)
  expect(
    afterStateDelete.screens.find((screen) => screen.id === authentication.id)?.states
  ).toHaveLength(2)
  await section.getByRole('button', { name: 'Delete Screen' }).click()
  const afterDelete = await modelSnapshot()
  expect(afterDelete.screens).toEqual([expect.objectContaining({ name: 'Dashboard' })])
  expect(afterDelete.interactions).toHaveLength(0)
})

test('authors an instance-local component variant interaction', async () => {
  const ids = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const pageId = store.state.currentPageId
    const componentSet = store.graph.createNode('COMPONENT_SET', pageId, { name: 'Toggle' })
    const current = store.graph.createNode('COMPONENT', componentSet.id, { name: 'State=Closed' })
    const target = store.graph.createNode('COMPONENT', componentSet.id, { name: 'State=Open' })
    store.graph.createNode('RECTANGLE', current.id, {
      name: 'Button Expand',
      width: 80,
      height: 32
    })
    const frame = store.graph.createNode('FRAME', pageId, { name: 'Variant authoring' })
    const model = structuredClone(store.graph.screenModel)
    model.screens.push({
      id: 'variant-authoring-screen',
      name: 'Variant authoring',
      route: null,
      frameIds: [frame.id],
      defaultFrameId: frame.id,
      states: []
    })
    store.graph.setScreenModel(model)
    const instance = store.graph.createInstance(current.id, frame.id)
    const sourceId = instance?.childIds[0]
    if (!instance || !sourceId) throw new Error('Expected a source in the component instance')
    store.select([sourceId])
    return { instanceId: instance.id, sourceId, targetId: target.id }
  })
  await selectNode(ids.sourceId)
  const section = propertySection(page, 'Screens & interactions')
  if (!(await section.count())) {
    const openDesignPanel = page.getByRole('button', { name: 'Ouvrir le panneau Design' })
    if (await openDesignPanel.count()) await openDesignPanel.click()
  }
  await expect(section).toBeVisible()
  await section.getByRole('button', { name: 'Add click interaction' }).click()
  const action = section.getByRole('combobox', { name: /^Action for interaction/ })
  await action.selectOption('setComponentVariant')
  await expect(
    section.getByRole('combobox', { name: /^Component instance for interaction/ })
  ).toHaveValue(ids.instanceId)
  await expect(
    section.getByRole('combobox', { name: /^Destination variant for interaction/ })
  ).toHaveValue(ids.targetId)
  await expect
    .poll(async () => {
      const model = await modelSnapshot()
      return model.interactions.find((interaction) => interaction.sourceNodeId === ids.sourceId)
        ?.action
    })
    .toEqual({
      type: 'setComponentVariant',
      componentInstanceId: ids.instanceId,
      targetVariantId: ids.targetId
    })
  await expect(page.getByTestId('screen-interaction-wires')).toBeVisible()
})
