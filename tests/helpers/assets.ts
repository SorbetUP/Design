import type { Page } from '@playwright/test'

/** The left panel starts collapsed: open it from the rail before switching to components. */
export async function openAssetsPanel(page: Page): Promise<void> {
  const tab = page.getByTestId('left-panel-assets-tab')
  if (!(await tab.isVisible())) await page.getByTestId('editor-panel-layers').click()
  await tab.click()
}
