import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'
import { createServer as createViteServer } from 'vite'

import type { ScreenModel } from '@open-pencil/scene-graph'

test('Develop connects to a local app and navigates through Screen routes', async ({ page }) => {
  await page.route('http://localhost:5173/**', async (route) => {
    await route.fulfill({
      contentType: 'text/html',
      body: '<main data-app-fixture>Local application preview</main>'
    })
  })
  await page.goto('/editor')
  await page.getByTestId('workspace-mode-develop').click()
  await expect(page.getByTestId('develop-workspace')).toBeAttached()

  const model: ScreenModel = {
    version: 3,
    entryScreenId: 'app-dashboard',
    screens: [
      {
        id: 'app-dashboard',
        name: 'Dashboard',
        route: '//example.com/outside',
        frameIds: [],
        defaultFrameId: null,
        states: []
      }
    ],
    interactions: [],
    codeBindings: []
  }
  await page.evaluate((screenModel) => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.graph.setScreenModel(screenModel)
  }, model)

  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5173')
  await page.getByTestId('application-preview-connect-button').click()

  await expect(page.getByTestId('application-preview-route-error')).toBeVisible()
  await expect(page.getByTestId('application-preview-status')).toContainText(
    'Serveur local joignable'
  )
  await page.getByTestId('application-preview-use-root').click()
  await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.graph.setScreenModel({
      ...store.graph.screenModel,
      screens: store.graph.screenModel.screens.map((screen) => ({
        ...screen,
        route: '/dashboard/42'
      }))
    })
  })
  await page.getByLabel('Screen route de l’application').selectOption('app-dashboard')

  const appFrame = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await expect(appFrame.locator('[data-app-fixture]')).toHaveText('Local application preview')
  const iframe = page.getByTestId('preview-viewport').locator('iframe')
  await expect(iframe).toHaveAttribute('src', 'http://localhost:5173/dashboard/42')
  await expect(iframe).not.toHaveAttribute('sandbox', /allow-same-origin/)
  await expect(page.getByTestId('preview-mode-prototype')).toHaveAttribute('aria-pressed', 'false')

  await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.graph.setScreenModel({
      ...store.graph.screenModel,
      screens: store.graph.screenModel.screens.map((screen) => ({
        ...screen,
        route: '/projects/:id'
      }))
    })
  })
  await expect(page.getByTestId('application-route-param-id')).toBeVisible()
  await page.getByTestId('application-route-param-id').fill('123')
  await expect(iframe).toHaveAttribute('src', 'http://localhost:5173/projects/123')

  await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.graph.setScreenModel({
      ...store.graph.screenModel,
      screens: store.graph.screenModel.screens.map((screen) => ({
        ...screen,
        route: '//example.com/outside'
      }))
    })
  })
  await expect(page.getByTestId('application-preview-route-error')).toBeVisible()
  await page.getByTestId('application-preview-use-root').click()
  await expect(iframe).toHaveAttribute('src', 'http://localhost:5173/')

  await page.getByTestId('preview-mode-prototype').click()
  await expect(page.getByTestId('preview-empty')).toBeAttached()
})

test('Develop shows a failed local app load and offers retry', async ({ page }) => {
  await page.route('http://localhost:5174/**', (route) => route.abort())
  await page.goto('/editor')
  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5174')
  await page.getByTestId('application-preview-connect-button').click()

  await expect(page.getByTestId('application-preview-error')).toBeVisible({
    timeout: 8000
  })
  await expect(page.getByTestId('application-preview-error')).toContainText('Vérifiez-le')
})

test('Develop keeps local app scripts isolated from the editor origin', async ({ page }) => {
  await page.route('http://localhost:5175/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<script>try { parent.document.body.dataset.openpencilEscaped = "true" } catch {};</script><main>Local app</main>'
    })
  )
  await page.goto('/editor')
  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5175')
  await page.getByTestId('application-preview-connect-button').click()

  const appFrame = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await expect(appFrame.locator('main')).toHaveText('Local app')
  await expect(page.locator('body')).not.toHaveAttribute('data-openpencil-escaped', 'true')
  await expect(page.getByTestId('preview-viewport').locator('iframe')).not.toHaveAttribute(
    'sandbox',
    /allow-same-origin/
  )
})

test('Develop reports server reachability without claiming an HTTP route succeeded', async ({
  page
}) => {
  await page.route('http://localhost:5176/**', (route) => route.fulfill({ status: 404 }))
  await page.goto('/editor')
  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5176')
  await page.getByTestId('application-preview-connect-button').click()

  await expect(page.getByTestId('application-preview-status')).toContainText(
    'Serveur local joignable'
  )
})

test('Develop preview receives real Vite HMR updates without an OpenPencil app bridge', async ({
  page
}) => {
  const root = mkdtempSync(join(tmpdir(), 'open-pencil-preview-hmr-'))
  mkdirSync(join(root, 'src'))
  writeFileSync(
    join(root, 'index.html'),
    '<!doctype html><html><body><main id="app"></main><script type="module" src="/src/main.ts"></script></body></html>'
  )
  writeFileSync(join(root, 'src', 'App.ts'), 'export const value = "before HMR"\n')
  writeFileSync(
    join(root, 'src', 'main.ts'),
    [
      "import { value } from './App.ts'",
      "const app = document.querySelector('#app')!",
      'const render = (nextValue: string) => { app.textContent = nextValue }',
      'render(value)',
      "if (import.meta.hot) import.meta.hot.accept('./App.ts', (module) => {",
      '  if (module) render(module.value)',
      '})',
      ''
    ].join('\n')
  )

  let server: Awaited<ReturnType<typeof createViteServer>> | undefined
  try {
    server = await createViteServer({
      configFile: false,
      root,
      appType: 'spa',
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, cors: true }
    })
    await server.listen()
    const applicationURL = server.resolvedUrls?.local?.find((url) => url.includes('127.0.0.1'))
    if (!applicationURL) throw new Error('Vite did not expose its loopback URL')
    const applicationOrigin = new URL(applicationURL).origin
    const hmrConnected = new Promise<void>((resolve) => {
      page.on('websocket', (websocket) => {
        if (new URL(websocket.url()).host !== new URL(applicationURL).host) return
        websocket.on('framereceived', ({ payload }) => {
          if (String(payload).includes('"type":"connected"')) resolve()
        })
      })
    })
    let applicationFrameNavigations = 0
    page.on('framenavigated', (frame) => {
      if (new URL(frame.url()).origin === applicationOrigin) applicationFrameNavigations += 1
    })

    await page.goto('/editor')
    await page.getByTestId('workspace-mode-develop').click()
    await page.getByTestId('preview-mode-application').click()
    await page.getByTestId('application-preview-url').fill(applicationURL)
    await page.getByTestId('application-preview-connect-button').click()

    const application = page.frameLocator('[data-test-id="preview-viewport"] iframe')
    await expect(application.locator('#app')).toHaveText('before HMR')
    await hmrConnected
    const navigationCountBeforeHMR = applicationFrameNavigations

    writeFileSync(join(root, 'src', 'App.ts'), 'export const value = "updated through Vite HMR"\n')
    await expect(application.locator('#app')).toHaveText('updated through Vite HMR', {
      timeout: 15_000
    })
    expect(applicationFrameNavigations).toBe(navigationCountBeforeHMR)
    await expect(page.getByTestId('preview-mode-application')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  } finally {
    try {
      if (server) await server.close()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
})

test('Develop refuses remote and same-origin application URLs', async ({ page }) => {
  await page.addInitScript(() => {
    // oxlint-disable-next-line open-pencil/no-direct-storage-access -- seed a poisoned value to verify startup validation
    localStorage.setItem('open-pencil:develop:application-url', 'https://example.com')
  })
  await page.goto('/editor')
  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await expect(page.getByTestId('application-preview-connect')).toBeVisible()
  await expect(page.getByTestId('preview-viewport')).not.toBeAttached()
  await page.getByTestId('application-preview-url').fill('https://example.com')
  await page.getByTestId('application-preview-connect-button').click()
  await expect(page.getByRole('alert')).toContainText('Connect to a local server')
  const applicationOrigin = await page.evaluate(() => window.location.origin)
  await page.getByTestId('application-preview-url').fill(applicationOrigin)
  await page.getByTestId('application-preview-connect-button').click()
  await expect(page.getByRole('alert')).toContainText('different origin from OpenPencil')
  await expect(page.getByTestId('application-preview-connect')).toBeVisible()
})
