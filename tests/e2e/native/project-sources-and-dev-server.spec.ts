import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { invokeNative } from '#tests/helpers/tauri/invoke'

let fixtureRoot = ''
const useRealFolderPicker = process.env.OPENPENCIL_E2E_REAL_FOLDER_PICKER === '1'

function getPanelServicePids(): number[] {
  const output = execFileSync(
    'osascript',
    [
      '-e',
      'tell application "System Events" to get unix id of every process whose name contains "openAndSavePanelService"'
    ],
    { timeout: 5_000, encoding: 'utf8' }
  ).trim()
  return output
    ? output
        .split(',')
        .map((pid) => Number(pid.trim()))
        .filter(Number.isInteger)
    : []
}

function chooseFolderInNativePicker(path: string, baselinePids: number[]): void {
  const script = `
    on run argv
    set targetPath to item 1 of argv
    set baselinePids to {}
    if (item 2 of argv) is not "" then
      set AppleScript's text item delimiters to ","
      set baselinePids to every text item of (item 2 of argv)
      set AppleScript's text item delimiters to ""
    end if
    tell application "System Events"
      set newPanelServicePid to 0
      set pickerRole to ""
      set pickerSheetDetected to false
      repeat 40 times
        repeat with candidate in (every process whose name contains "openAndSavePanelService")
          try
            set candidatePid to unix id of candidate
            if (candidatePid as text) is not in baselinePids then set newPanelServicePid to candidatePid
          end try
        end repeat
        try
          tell process "OpenPencil"
            if exists sheet 1 of window 1 then
              set pickerRole to role description of sheet 1 of window 1 as text
              set pickerSheetDetected to pickerRole is "sheet"
              if newPanelServicePid is not 0 and pickerSheetDetected then exit repeat
            end if
          end tell
        end try
        delay 0.25
      end repeat
      if newPanelServicePid is 0 then error "No new openAndSavePanelService process appeared after the attach action"
      if not pickerSheetDetected then error "The new panel-service process did not produce an OpenPencil sheet"
      tell process "OpenPencil"
        set frontmost to true
        keystroke "g" using {command down, shift down}
        delay 0.75
        keystroke targetPath
        key code 36
        delay 0.75
        key code 36
      end tell
    end tell
    return "new panel-service PID: " & newPanelServicePid & "; OpenPencil sheet role: " & pickerRole
    end run
  `
  let pickerState: string
  try {
    pickerState = execFileSync('osascript', ['-e', script, '--', path, baselinePids.join(',')], {
      timeout: 15_000,
      encoding: 'utf8'
    })
  } catch (cause) {
    const details = cause instanceof Error ? cause.message : String(cause)
    throw new Error(`Could not drive the macOS folder picker: ${details}`)
  }
  console.info(`Native picker accessibility state: ${pickerState.trim()}`)
}

describe('native project sources and development server', () => {
  before(async function () {
    this.timeout(180_000)
    fixtureRoot = realpathSync(mkdtempSync(join(tmpdir(), 'open-pencil-project-native-test-')))
    mkdirSync(join(fixtureRoot, 'src'))
    writeFileSync(join(fixtureRoot, 'src', 'App.ts'), 'export const value = "initial"\n')
    writeFileSync(
      join(fixtureRoot, 'package.json'),
      JSON.stringify(
        {
          name: 'open-pencil-native-fixture',
          scripts: {
            dev: 'node -e \'const {spawn}=require("node:child_process"); console.log("native-stdout:"+process.cwd()); console.error("native-stderr"); const c=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"}); console.log("native-child:"+c.pid); setInterval(()=>{},1000)\''
          }
        },
        null,
        2
      )
    )
    const initialURL = await browser.getUrl()
    await browser.url(new URL('/editor', initialURL).toString())
    await $('[data-test-id="workspace-mode-develop"]').waitForExist({ timeout: 30_000 })
    await browser.waitUntil(async () => browser.execute(() => Boolean(window.__TAURI__?.core)), {
      timeout: 10_000
    })
    if (!useRealFolderPicker) {
      await invokeNative('native_test_set_next_project_source_pick', { root: fixtureRoot })
    }
  })

  after(async () => {
    try {
      const status = await invokeNative<{
        sessionId: string
      } | null>('project_dev_server_status')
      if (status) {
        await invokeNative('stop_project_dev_server', { sessionId: status.sessionId })
        await browser.waitUntil(async () => !(await invokeNative('project_dev_server_status')), {
          timeout: 15_000
        })
      }
      await invokeNative('detach_project_source_root')
    } finally {
      if (fixtureRoot) rmSync(fixtureRoot, { recursive: true, force: true })
    }
  })

  it('attaches, edits, saves, and detects an external source-file conflict', async function () {
    this.timeout(180_000)
    if (useRealFolderPicker && process.platform !== 'darwin') this.skip()
    await $('[data-test-id="workspace-mode-develop"]').click()
    await $('[data-test-id="develop-source-project"]').click()
    const panelServicePids = useRealFolderPicker ? getPanelServicePids() : []
    await $('[data-test-id="project-sources-attach"]').click()
    if (useRealFolderPicker) chooseFolderInNativePicker(fixtureRoot, panelServicePids)
    try {
      await browser.waitUntil(
        async () => (await invokeNative('attached_project_source_root')) === fixtureRoot,
        { timeout: 20_000 }
      )
    } catch {
      const panelText = await $('[data-test-id="project-sources-panel"]').getText()
      throw new Error(`The project folder was not attached; source panel: ${panelText}`)
    }
    assert.equal(await invokeNative('attached_project_source_root'), fixtureRoot)

    const bindingNodeId = await browser.execute(() => {
      const store = window.openPencil?.getStore?.()
      if (!store) throw new Error('OpenPencil store not initialized')
      const node = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
        name: 'Bound project source',
        width: 100,
        height: 40
      })
      store.graph.setScreenModel({
        ...store.graph.screenModel,
        codeBindings: [
          ...store.graph.screenModel.codeBindings,
          { designNodeId: node.id, sourceFile: 'src/App.ts', symbol: 'value' }
        ]
      })
      store.select([node.id])
      return node.id
    })

    const panel = $('[data-test-id="project-sources-panel"]')
    const openBinding = panel.$('[data-test-id="project-sources-open-binding"]')
    await openBinding.waitForDisplayed()
    await openBinding.click()
    await browser.waitUntil(
      async () =>
        (await panel.$('[data-test-id="project-sources-status"]').getText()) === 'Fichier chargé',
      { timeout: 15_000 }
    )
    const editor = panel.$('[data-slot="code-editor"] .cm-content')
    await editor.waitForDisplayed()
    assert.ok((await editor.getText()).includes('initial'))
    assert.ok(bindingNodeId.length > 0)

    await editor.click()
    await editor.setValue('export const value = "discard this draft"')
    await panel.$('[data-test-id="project-sources-discard"]').click()
    await browser.waitUntil(async () => (await editor.getText()).includes('initial'))
    assert.equal(
      readFileSync(join(fixtureRoot, 'src', 'App.ts'), 'utf8'),
      'export const value = "initial"\n'
    )

    writeFileSync(
      join(fixtureRoot, 'src', 'App.ts'),
      'export const value = "external before reload"\n'
    )
    await panel.$('[data-test-id="project-sources-reload"]').click()
    await browser.waitUntil(async () => (await editor.getText()).includes('external before reload'))

    writeFileSync(join(fixtureRoot, 'src', 'App.ts'), 'export const value = "initial"\n')
    await panel.$('[data-test-id="project-sources-reload"]').click()
    await browser.waitUntil(async () => (await editor.getText()).includes('initial'))

    await editor.click()
    await editor.setValue('export const value = "saved by native test"')
    await $('[data-test-id="project-sources-save"]').click()
    await browser.waitUntil(
      async () =>
        readFileSync(join(fixtureRoot, 'src', 'App.ts'), 'utf8').includes('saved by native test'),
      { timeout: 15_000 }
    )

    writeFileSync(join(fixtureRoot, 'src', 'App.ts'), 'export const value = "external edit"\n')
    await editor.click()
    await editor.setValue('export const value = "must not overwrite"')
    await $('[data-test-id="project-sources-save"]').click()
    await browser.waitUntil(
      async () =>
        (await $('[data-test-id="project-sources-status"]').getText()).includes('changed on disk'),
      { timeout: 15_000 }
    )
    assert.equal(
      readFileSync(join(fixtureRoot, 'src', 'App.ts'), 'utf8'),
      'export const value = "external edit"\n'
    )
  })

  it('launches the confirmed script, captures output and cleans its process group on window teardown', async function () {
    if (useRealFolderPicker) this.skip()
    this.timeout(90_000)
    await $('[data-test-id="workspace-mode-develop"]').click()
    await $('[data-test-id="develop-source-project"]').click()
    const attachedRoot = await invokeNative('attached_project_source_root')
    if (attachedRoot !== fixtureRoot) {
      await invokeNative('native_test_set_next_project_source_pick', { root: fixtureRoot })
      await $('[data-test-id="project-sources-attach"]').click()
      await browser.waitUntil(
        async () => (await invokeNative('attached_project_source_root')) === fixtureRoot,
        { timeout: 15_000, timeoutMsg: 'the server test should attach its own project fixture' }
      )
    }
    const server = $('[data-test-id="project-dev-server"]')
    await server.waitForDisplayed()
    const options = await invokeNative<{ managers: string[]; scripts: { name: string }[] }>(
      'list_project_dev_server_options'
    )
    assert.ok(options.managers.length > 0, 'the native test needs an installed package manager')
    assert.ok(options.scripts.some(({ name }) => name === 'dev'))
    await browser.waitUntil(
      async () => $('[data-test-id="project-dev-server-start"]').isEnabled(),
      { timeout: 10_000 }
    )

    await invokeNative('native_test_confirm_next_project_dev_server_start')
    await $('[data-test-id="project-dev-server-start"]').click()
    await browser.waitUntil(async () => Boolean(await invokeNative('project_dev_server_status')), {
      timeout: 25_000
    })
    await browser.waitUntil(
      async () => {
        const current = await invokeNative<{
          root: string
          script: string
          logs: string
        }>('project_dev_server_status')
        return Boolean(
          current &&
          current.root === fixtureRoot &&
          current.script === 'dev' &&
          current.logs.includes(`native-stdout:${fixtureRoot}`) &&
          current.logs.includes('native-stderr') &&
          current.logs.includes('native-child:')
        )
      },
      { timeout: 20_000, timeoutMsg: 'native script output should reach the session log buffer' }
    )
    const status = await invokeNative<{
      sessionId: string
      root: string
      script: string
      logs: string
    }>('project_dev_server_status')
    assert.equal(status.root, fixtureRoot)
    assert.equal(status.script, 'dev')
    assert.ok(status.logs.includes(`native-stdout:${fixtureRoot}`))
    assert.match(status.logs, /native-stderr/)
    const childPid = Number(status.logs.match(/native-child:(\d+)/)?.[1])
    assert.ok(Number.isInteger(childPid) && childPid > 0, 'the fixture should report its child pid')
    await $('[data-test-id="project-dev-server-stop"]').click()
    await browser.waitUntil(async () => !(await invokeNative('project_dev_server_status')), {
      timeout: 15_000
    })
    await browser.waitUntil(
      async () => {
        try {
          process.kill(childPid, 0)
          return false
        } catch (error) {
          return (error as NodeJS.ErrnoException).code === 'ESRCH'
        }
      },
      { timeout: 10_000 }
    )
    await invokeNative('native_test_confirm_next_project_dev_server_start')
    await $('[data-test-id="project-dev-server-start"]').click()
    await browser.waitUntil(async () => Boolean(await invokeNative('project_dev_server_status')), {
      timeout: 25_000
    })
    await browser.waitUntil(
      async () => {
        const current = await invokeNative<{ logs: string }>('project_dev_server_status')
        return Boolean(current?.logs.includes('native-child:'))
      },
      { timeout: 20_000, timeoutMsg: 'native fixture should start a child before teardown' }
    )
    const teardownStatus = await invokeNative<{
      sessionId: string
      logs: string
    }>('project_dev_server_status')
    const teardownChildPid = Number(teardownStatus.logs.match(/native-child:(\d+)/)?.[1])
    assert.ok(
      Number.isInteger(teardownChildPid) && teardownChildPid > 0,
      'the teardown fixture should report its child pid'
    )
    await invokeNative('native_test_window_destroyed_cleanup')
    await browser.waitUntil(async () => !(await invokeNative('project_dev_server_status')), {
      timeout: 15_000
    })
    assert.equal(await invokeNative('attached_project_source_root'), null)
    await browser.waitUntil(
      async () => {
        try {
          process.kill(teardownChildPid, 0)
          return false
        } catch (error) {
          return (error as NodeJS.ErrnoException).code === 'ESRCH'
        }
      },
      { timeout: 10_000 }
    )
  })
})
