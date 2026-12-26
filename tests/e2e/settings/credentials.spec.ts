import { expect, test } from '@playwright/test'

test('editor settings stay focused on general, AI, media and diagnostics', async ({ page }) => {
  await page.goto('/editor?test')
  await page.getByTestId('open-settings').click()

  const dialog = page.getByTestId('app-settings-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('settings-section-general')).toBeVisible()
  await expect(dialog.getByTestId('settings-section-ai')).toBeVisible()
  await expect(dialog.getByTestId('settings-section-media')).toBeVisible()
  await expect(dialog.getByTestId('settings-section-diagnostics')).toBeVisible()
  await expect(dialog.getByTestId('settings-section-storage')).toHaveCount(0)
  await expect(dialog.getByTestId('settings-section-mcp')).toBeVisible()
})

test('browser editor exposes the local Onlook AI fallback without a fake running tool', async ({
  page
}) => {
  await page.goto('/editor')
  await page.getByTestId('properties-tab-ai').click()
  await expect(
    page.getByText('OpenCodex selected · availability is shown in the model menu')
  ).toBeVisible()
  await expect(page.getByText('OpenCodex connected')).toHaveCount(0)
  await expect(page.getByText('Running…', { exact: true })).toHaveCount(0)
})

test('OpenCodex model and reflection controls are live in the chat composer', async ({ page }) => {
  await page.goto('/editor')
  await page.getByTestId('properties-tab-ai').click()

  const control = page.getByTestId('opencodex-model-control').last()
  await expect(control).toBeVisible()
  await control.click()
  await expect(page.getByTestId('opencodex-preferences-popover')).toBeVisible()

  await page.getByTestId('opencodex-model-selector').click()
  await page.getByText('GPT-5.5', { exact: true }).click()
  const high = page.getByRole('button', { name: 'High', exact: true })
  await high.click()
  await expect(high).toHaveAttribute('aria-pressed', 'true')
  await expect(control).toContainText('GPT-5.5')
  await expect(control).toContainText('High')
})
