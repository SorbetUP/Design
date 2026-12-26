import { expect, test } from '@playwright/test'

import { generateApplicationDOMBridgeSnippet } from '@/app/code/application-dom-bridge'

test('Develop copies an opt-in DOM bridge and selects a bound node without stopping app clicks', async ({
  page
}) => {
  await page.goto('/editor')
  const designNodeId = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const node = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
      name: 'Bridge target',
      width: 100,
      height: 40
    })
    store.graph.setScreenModel({
      version: 3,
      entryScreenId: null,
      screens: [],
      interactions: [],
      codeBindings: [
        {
          designNodeId: node.id,
          sourceFile: 'src/App.vue',
          symbol: 'SaveButton',
          runtimeSelector: '#bridge-button'
        }
      ]
    })
    return node.id
  })
  const parentOrigin = await page.evaluate(() => window.location.origin)
  const snippet = generateApplicationDOMBridgeSnippet(
    [{ designNodeId, runtimeSelector: '#bridge-button' }],
    [parentOrigin]
  )
  if (!snippet) throw new Error('Could not generate DOM bridge fixture')
  await page.route('http://localhost:5180/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<button id="bridge-button" onclick="document.body.dataset.clicks = String(Number(document.body.dataset.clicks || 0) + 1)">Save</button><script>window.addEventListener('message', (event) => { if (event.data?.type === 'challenge') console.log('bridge-challenge:' + JSON.stringify(event.data)) })</script><script>${snippet}</script>`
    })
  )

  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5180')
  await expect(page.getByText(/Seule l’URL de départ est vérifiée/)).toBeVisible()
  await expect(page.getByText(/peut ensuite rediriger vers une origine externe/)).toBeVisible()
  await page.getByTestId('application-preview-connect-button').click()
  await expect(page.getByTestId('application-preview-status')).toContainText(
    'Serveur local joignable'
  )
  await page.getByTestId('application-dom-bridge-open').click()
  await page.getByTestId(`application-dom-bridge-binding-${designNodeId}`).check()
  await page.getByTestId('application-dom-bridge-copy').click()
  const bridgeChallengePromise = page.waitForEvent('console', (message) =>
    message.text().startsWith('bridge-challenge:')
  )
  await page.getByTestId('application-dom-bridge-toggle').click()
  await expect(page.getByTestId('application-dom-bridge-status')).toContainText('Pont prêt')

  const appFrame = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await appFrame.getByRole('button', { name: 'Save' }).click()
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.openPencil?.getStore?.()?.state.selectedIds.has(id),
        designNodeId
      )
    )
    .toBe(true)
  await expect(appFrame.locator('body')).toHaveAttribute('data-clicks', '1')

  const challenge = JSON.parse(
    (await bridgeChallengePromise).text().slice('bridge-challenge:'.length)
  ) as {
    nonce: string
    generation: number
  }
  await appFrame.locator('body').evaluate(
    (body, { currentChallenge, parentOrigin }) => {
      body.ownerDocument.defaultView?.parent.postMessage(
        {
          protocol: 'open-pencil-dom-bridge',
          version: 1,
          type: 'select',
          nonce: currentChallenge.nonce,
          generation: currentChallenge.generation,
          designNodeId: 'node-not-bound'
        },
        parentOrigin
      )
    },
    { currentChallenge: challenge, parentOrigin }
  )
  await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    store.select([])
  })
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.openPencil?.getStore?.()?.state.selectedIds.has(id),
        designNodeId
      )
    )
    .toBe(false)
})

test('Develop sends only a challenge to an app reached by redirect without the copied snippet', async ({
  page
}) => {
  await page.goto('/editor')
  const designNodeId = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const node = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
      name: 'Redirect target',
      width: 100,
      height: 40
    })
    store.graph.setScreenModel({
      version: 3,
      entryScreenId: null,
      screens: [],
      interactions: [],
      codeBindings: [
        {
          designNodeId: node.id,
          sourceFile: 'private/source-file.vue',
          symbol: 'PrivateSymbol',
          runtimeSelector: '#private-selector'
        }
      ]
    })
    return node.id
  })
  await page.route('http://localhost:5180/**', (route) => {
    const isLanding = new URL(route.request().url()).pathname === '/landing'
    return route.fulfill({
      contentType: 'text/html',
      body: isLanding
        ? `<main>Redirected application</main><script>window.addEventListener('message', (event) => { if (event.data?.type === 'challenge') console.log('redirect-challenge:' + JSON.stringify(event.data)) })</script>`
        : `<script>location.replace('/landing')</script>`
    })
  })

  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5180')
  await page.getByTestId('application-preview-connect-button').click()
  const appFrame = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await expect(appFrame.locator('main')).toHaveText('Redirected application')
  await page.getByTestId('application-dom-bridge-open').click()
  await page.getByTestId(`application-dom-bridge-binding-${designNodeId}`).check()
  await page.getByTestId('application-dom-bridge-copy').click()
  const challengePromise = page.waitForEvent('console', (message) =>
    message.text().startsWith('redirect-challenge:')
  )
  await page.getByTestId('application-dom-bridge-toggle').click()
  const challenge = JSON.parse(
    (await challengePromise).text().slice('redirect-challenge:'.length)
  ) as { generation: number; nonce: string; protocol: string; type: string; version: number }
  expect(Object.keys(challenge).sort()).toEqual([
    'generation',
    'nonce',
    'protocol',
    'type',
    'version'
  ])
  expect(JSON.stringify(challenge)).not.toContain(designNodeId)
  expect(JSON.stringify(challenge)).not.toContain('private/source-file.vue')
  expect(JSON.stringify(challenge)).not.toContain('#private-selector')
})

test('Develop revokes a DOM bridge challenge after its handshake expires', async ({ page }) => {
  await page.goto('/editor')
  const designNodeId = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const node = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
      name: 'Timed target',
      width: 100,
      height: 40
    })
    store.graph.setScreenModel({
      version: 3,
      entryScreenId: null,
      screens: [],
      interactions: [],
      codeBindings: [
        {
          designNodeId: node.id,
          sourceFile: 'src/App.vue',
          symbol: 'TimedTarget',
          runtimeSelector: '#timed-target'
        }
      ]
    })
    store.select([])
    return node.id
  })
  await page.route('http://localhost:5180/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<button id="timed-target">Target</button>' })
  )
  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5180')
  await page.getByTestId('application-preview-connect-button').click()
  const appFrame = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await expect(appFrame.getByRole('button', { name: 'Target' })).toBeVisible()
  await page.getByTestId('application-dom-bridge-open').click()
  await page.getByTestId(`application-dom-bridge-binding-${designNodeId}`).check()
  await page.getByTestId('application-dom-bridge-copy').click()
  const challengePromise = page.waitForEvent('console', (message) =>
    message.text().startsWith('expired-challenge:')
  )
  await appFrame.locator('body').evaluate((body) => {
    body.ownerDocument.defaultView?.addEventListener('message', (event) => {
      if (event.data?.type === 'challenge') {
        console.debug('expired-challenge:' + JSON.stringify(event.data))
      }
    })
  })
  await page.getByTestId('application-dom-bridge-toggle').click()
  const challenge = JSON.parse(
    (await challengePromise).text().slice('expired-challenge:'.length)
  ) as { generation: number; nonce: string }
  await expect(page.getByTestId('application-dom-bridge-status')).toContainText(
    'handshake expiré',
    { timeout: 6000 }
  )
  await appFrame.locator('body').evaluate(
    (body, { currentChallenge, nodeId }) => {
      body.ownerDocument.defaultView?.parent.postMessage(
        {
          protocol: 'open-pencil-dom-bridge',
          version: 1,
          type: 'select',
          nonce: currentChallenge.nonce,
          generation: currentChallenge.generation,
          designNodeId: nodeId
        },
        '*'
      )
    },
    { currentChallenge: challenge, nodeId: designNodeId }
  )
  await expect
    .poll(() => page.evaluate(() => window.openPencil?.getStore?.()?.state.selectedIds.size))
    .toBe(0)
})

test('Develop escapes script terminators embedded in a copied runtime selector', async ({
  page
}) => {
  await page.goto('/editor')
  const designNodeId = await page.evaluate(() => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const node = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
      name: 'Markup target',
      width: 100,
      height: 40
    })
    store.graph.setScreenModel({
      version: 3,
      entryScreenId: null,
      screens: [],
      interactions: [],
      codeBindings: [
        {
          designNodeId: node.id,
          sourceFile: 'src/App.vue',
          symbol: 'MarkupTarget',
          runtimeSelector: '</script><script>window.openPencilSnippetBreakout = true</script>'
        }
      ]
    })
    return node.id
  })
  const parentOrigin = await page.evaluate(() => window.location.origin)
  const snippet = generateApplicationDOMBridgeSnippet(
    [
      {
        designNodeId,
        runtimeSelector: '</script><script>window.openPencilSnippetBreakout = true</script>'
      }
    ],
    [parentOrigin]
  )
  if (!snippet) throw new Error('Could not generate escaped bridge fixture')
  await page.route('http://localhost:5180/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<script>${snippet}</script><main>Safe copied snippet</main>`
    })
  )
  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5180')
  await page.getByTestId('application-preview-connect-button').click()
  const appFrame = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await expect(appFrame.locator('main')).toHaveText('Safe copied snippet')
  await expect
    .poll(() =>
      appFrame
        .locator('body')
        .evaluate(
          (body) =>
            (body.ownerDocument.defaultView as Window & { openPencilSnippetBreakout?: boolean })
              .openPencilSnippetBreakout
        )
    )
    .toBeUndefined()
})

test('Develop reports DOM binding diagnostics and resolves selectors after app rerender', async ({
  page
}) => {
  const bindingConfigs = [
    ['Invalid selector', '['],
    ['Missing target', '#missing-target'],
    ['Ambiguous target', '.ambiguous-target'],
    ['Collision first', '#collision-target'],
    ['Collision second', '#collision-target'],
    ['Rerender target', '#rerender-target'],
    ...Array.from(
      { length: 24 },
      (_, index) => [`Bulk missing ${index}`, `#bulk-missing-${index}`] as const
    )
  ] as const
  await page.goto('/editor')
  const bindingNodes = await page.evaluate((configs) => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const nodes = configs.map(([name]) =>
      store.graph.createNode('RECTANGLE', store.state.currentPageId, {
        name,
        width: 100,
        height: 40
      })
    )
    const nodeAt = (index: number) => {
      const node = nodes[index]
      if (!node) throw new Error(`Missing fixture node ${index}`)
      return node
    }
    store.graph.setScreenModel({
      version: 3,
      entryScreenId: null,
      screens: [],
      interactions: [],
      codeBindings: configs.map(([, runtimeSelector], index) => ({
        designNodeId: nodeAt(index).id,
        sourceFile: 'src/App.vue',
        runtimeSelector
      }))
    })
    store.select([])
    return Object.fromEntries(configs.map(([name], index) => [name, nodeAt(index).id]))
  }, bindingConfigs)
  const parentOrigin = await page.evaluate(() => window.location.origin)
  const snippet = generateApplicationDOMBridgeSnippet(
    bindingConfigs.map(([name, runtimeSelector]) => ({
      designNodeId: bindingNodes[name],
      runtimeSelector
    })),
    [parentOrigin]
  )
  if (!snippet) throw new Error('Could not generate diagnostics bridge fixture')
  await page.route('http://localhost:5180/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<script>${snippet}</script><button id="collision-target">Collision</button><button class="ambiguous-target">One</button><button class="ambiguous-target">Two</button><main id="app">Initial app</main>`
    })
  )
  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5180')
  await page.getByTestId('application-preview-connect-button').click()
  await expect(page.getByTestId('application-preview-status')).toContainText(
    'Serveur local joignable'
  )
  const appFrame = page.frameLocator('[data-test-id="preview-viewport"] iframe')
  await page.getByTestId('application-dom-bridge-open').click()
  for (const id of Object.values(bindingNodes)) {
    await page.getByTestId(`application-dom-bridge-binding-${id}`).check()
  }
  await page.getByTestId('application-dom-bridge-copy').click()
  await page.getByTestId('application-dom-bridge-toggle').click()
  await expect(page.getByTestId('application-dom-bridge-status')).toContainText('Pont prêt')

  const diagnostics = page.getByTestId('application-dom-bridge-diagnostics')
  await expect(diagnostics).toContainText('Sélecteur CSS invalide · Invalid selector')
  await expect(diagnostics).toContainText(
    'Aucun élément ne correspond au sélecteur · Missing target'
  )
  await expect(diagnostics).toContainText(
    'Plusieurs éléments correspondent au sélecteur · Ambiguous target'
  )
  await expect(
    diagnostics.getByText(/^Aucun élément ne correspond au sélecteur · Bulk missing/)
  ).toHaveCount(24)

  await appFrame.getByRole('button', { name: 'Collision' }).click()
  await expect(diagnostics).toContainText(
    'Plusieurs bindings pointent vers le même élément · Collision first'
  )
  await expect(diagnostics).toContainText(
    'Plusieurs bindings pointent vers le même élément · Collision second'
  )

  await page.evaluate(() => window.openPencil?.getStore?.()?.select([]))
  await appFrame.locator('#app').evaluate((app) => {
    app.innerHTML = '<button id="rerender-target">Remounted target</button>'
  })
  await appFrame.getByRole('button', { name: 'Remounted target' }).click()
  const rerenderId = bindingNodes['Rerender target']
  await expect
    .poll(() =>
      page.evaluate((id) => window.openPencil?.getStore?.()?.state.selectedIds.has(id), rerenderId)
    )
    .toBe(true)
})

test('Develop ignores unbound diagnostic floods and reports when valid diagnostics are truncated', async ({
  page
}) => {
  const bindingConfigs = Array.from(
    { length: 33 },
    (_, index) => [`Missing target ${index}`, `#missing-target-${index}`] as const
  ).concat([['Selectable target', '#select-target'] as const])
  await page.goto('/editor')
  const bindingNodes = await page.evaluate((configs) => {
    const store = window.openPencil?.getStore?.()
    if (!store) throw new Error('OpenPencil store not initialized')
    const nodes = configs.map(([name]) =>
      store.graph.createNode('RECTANGLE', store.state.currentPageId, {
        name,
        width: 100,
        height: 40
      })
    )
    const nodeAt = (index: number) => {
      const node = nodes[index]
      if (!node) throw new Error(`Missing fixture node ${index}`)
      return node
    }
    const configAt = (index: number) => {
      const config = configs[index]
      if (!config) throw new Error(`Missing binding config ${index}`)
      return config
    }
    store.graph.setScreenModel({
      version: 3,
      entryScreenId: null,
      screens: [],
      interactions: [],
      codeBindings: configs.map(([, runtimeSelector], index) => ({
        designNodeId: nodeAt(index).id,
        sourceFile: 'src/App.vue',
        symbol: configAt(index)[0],
        runtimeSelector
      }))
    })
    store.select([])
    return Object.fromEntries(configs.map(([name], index) => [name, nodeAt(index).id]))
  }, bindingConfigs)
  const parentOrigin = await page.evaluate(() => window.location.origin)
  const snippet = generateApplicationDOMBridgeSnippet(
    bindingConfigs.map(([name, runtimeSelector]) => ({
      designNodeId: bindingNodes[name],
      runtimeSelector
    })),
    [parentOrigin]
  )
  if (!snippet) throw new Error('Could not generate diagnostics flood fixture')
  const forgedMessages = `<script>window.addEventListener('message', (event) => { if (event.data?.type !== 'challenge') return; for (let index = 0; index < 32; index++) { parent.postMessage({ protocol: event.data.protocol, version: event.data.version, type: 'diagnostic', nonce: event.data.nonce, generation: event.data.generation, designNodeId: 'not-bound-' + index, code: 'unmatched' }, event.origin) } for (let index = 0; index < 20; index++) { parent.postMessage({ protocol: event.data.protocol, version: event.data.version, type: 'select', nonce: event.data.nonce, generation: event.data.generation, designNodeId: 'not-bound-' + index }, event.origin) } })</script>`
  await page.route('http://localhost:5180/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `${forgedMessages}<script>${snippet}</script><button id="select-target">Selectable</button><main>Diagnostic flood fixture</main>`
    })
  )
  await page.getByTestId('workspace-mode-develop').click()
  await page.getByTestId('preview-mode-application').click()
  await page.getByTestId('application-preview-url').fill('http://localhost:5180')
  await page.getByTestId('application-preview-connect-button').click()
  await expect(page.getByTestId('application-preview-status')).toContainText(
    'Serveur local joignable'
  )
  await page.getByTestId('application-dom-bridge-open').click()
  for (const id of Object.values(bindingNodes)) {
    await page.getByTestId(`application-dom-bridge-binding-${id}`).check()
  }
  await page.getByTestId('application-dom-bridge-copy').click()
  await page.getByTestId('application-dom-bridge-toggle').click()
  await expect(page.getByTestId('application-dom-bridge-status')).toContainText('Pont prêt')

  const diagnostics = page.getByTestId('application-dom-bridge-diagnostics')
  await expect(diagnostics.getByRole('listitem')).toHaveCount(32)
  await expect(
    diagnostics.getByText('Diagnostics supplémentaires masqués (limite de sécurité atteinte).')
  ).toBeVisible()
  await expect(diagnostics).not.toContainText('not-bound-')
  await expect(diagnostics).toContainText(
    'Aucun élément ne correspond au sélecteur · Missing target'
  )
  const selectableId = bindingNodes['Selectable target']
  if (!selectableId) throw new Error('Missing selectable target fixture binding')
  await page.evaluate(() => window.openPencil?.getStore?.()?.select([]))
  await page
    .frameLocator('[data-test-id="preview-viewport"] iframe')
    .getByRole('button', {
      name: 'Selectable'
    })
    .click()
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.openPencil?.getStore?.()?.state.selectedIds.has(id),
        selectableId
      )
    )
    .toBe(true)
})
