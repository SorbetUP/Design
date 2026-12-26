import { expect, test, useEditorSetup } from '#tests/e2e/fixtures'
import { expectDefined } from '#tests/helpers/assert'

const editor = useEditorSetup()

async function openPanel(name: string): Promise<void> {
  await editor.page.getByTestId('editor-panel-launcher').click()
  await editor.page.getByRole('button', { name, exact: true }).click()
}

test('layers panel opens and can be resized', async () => {
  await openPanel('Layers')
  const panel = editor.page.getByTestId('layers-panel')
  const before = expectDefined(await panel.boundingBox(), 'layers panel bounds')
  const handle = expectDefined(
    await editor.page.getByTestId('left-splitter-handle').boundingBox(),
    'left splitter handle bounds'
  )

  await editor.page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await editor.page.mouse.down()
  await editor.page.mouse.move(handle.x + handle.width / 2 + 80, handle.y + handle.height / 2, {
    steps: 10
  })
  await editor.page.mouse.up()
  await editor.canvas.waitForRender()

  const after = expectDefined(await panel.boundingBox(), 'resized layers panel bounds')
  expect(after.width).toBeGreaterThan(before.width + 40)
  editor.canvas.assertNoErrors()
})

test('panel width persists after reopening the panel', async () => {
  const recordedWidth = expectDefined(
    await editor.page.getByTestId('layers-panel').boundingBox(),
    'persisted layers panel bounds'
  ).width

  await editor.page.reload()
  await editor.canvas.waitForInit()
  await openPanel('Layers')

  const after = expectDefined(
    await editor.page.getByTestId('layers-panel').boundingBox(),
    'reopened layers panel bounds'
  )
  // The splitter rounds percentage sizes to the nearest tenth.
  expect(Math.abs(after.width - recordedWidth)).toBeLessThanOrEqual(5)
  editor.canvas.assertNoErrors()
})

test('panel launcher swaps panels and closing one frees the canvas', async () => {
  await openPanel('Branches')
  await expect(editor.page.getByText('Branches', { exact: true }).first()).toBeVisible()
  await openPanel('Pages')
  await expect(editor.page.getByTestId('pages-panel')).toBeVisible()

  await openPanel('Pages')
  await expect(editor.page.getByTestId('pages-panel')).toHaveCount(0)
  await expect(editor.page.getByTestId('left-splitter-handle')).toHaveCount(0)
  await expect(editor.page.getByTestId('editor-panel-launcher')).toBeVisible()
  editor.canvas.assertNoErrors()
})

test('images panel imports a real local image into the document', async () => {
  await openPanel('Images')
  const chooser = editor.page.waitForEvent('filechooser')
  await editor.page.getByRole('button', { name: 'Upload image', exact: true }).click()
  await (await chooser).setFiles('tests/fixtures/vectorize/pilot_avatar.png')

  await expect(editor.page.getByRole('status')).toContainText('1 image added to the canvas.')
  await expect(editor.page.getByRole('button', { name: /Select image/ })).toBeVisible()
  editor.canvas.assertNoErrors()
})

test('design and chat tabs collapse the whole properties panel', async () => {
  await editor.page.getByTestId('properties-tab-design').click()
  await expect(editor.page.getByTestId('properties-panel')).toHaveCount(0)
  await editor.page.getByRole('button', { name: 'Open properties panel', exact: true }).click()

  const propertiesTabs = editor.page.getByTestId('properties-tabs')
  const chatTab = editor.page.getByTestId('properties-tab-ai')
  await chatTab.click()
  await chatTab.click()
  await expect(propertiesTabs).toHaveCount(0)
  await expect(
    editor.page.getByRole('button', { name: 'Open properties panel', exact: true })
  ).toBeVisible()
  editor.canvas.assertNoErrors()
})

test('code chat panel can be hidden and reopened', async () => {
  await editor.page.getByRole('button', { name: 'Code', exact: true }).click()
  const propertiesPanel = editor.page.getByTestId('properties-panel')
  const collapseButton = editor.page.getByRole('button', {
    name: 'Masquer le panneau Chat',
    exact: true
  })

  await expect(propertiesPanel).toBeVisible()
  await collapseButton.click()
  await expect(propertiesPanel).toHaveCount(0)
  await editor.page.getByRole('button', { name: 'Open properties panel', exact: true }).click()
  await expect(collapseButton).toBeVisible()
  editor.canvas.assertNoErrors()
})
