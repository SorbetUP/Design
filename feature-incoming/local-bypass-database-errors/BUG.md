# Local bypass database errors

- Request: Fix tRPC errors shown by the Onlook local auth bypass when Supabase/Postgres is not running.
- Level: medium
- Date: 2026-09-15
- Slug: local-bypass-database-errors

## Summary
- [x] Local bypass still made database-backed tRPC queries when Supabase/Postgres was unavailable.
- [x] The blank-project action also attempted `sandbox.fork` and surfaced a tRPC error without a database.
- [x] Local project creation now opens a deterministic local editor project and stores it in browser storage.
- [x] OpenCodex chat works without Supabase, CodeSandbox, IndexedDB, or Git.

## Repro Steps
- [x] Enable `ONLOOK_LOCAL_AUTH_BYPASS=true`.
- [x] Start the web app without local Supabase/Postgres or Docker.
- [x] Open `/projects` or `/projects/import/local`.
- [x] Observe failed `user.get`, `project.list`, and `subscription.get` requests in the server log/browser issue panel.

## Environment
- [x] Onlook web client, local development mode, 2026-09-15.
- [x] OpenCodex proxy available on `127.0.0.1:10100`; Supabase/Postgres unavailable.

## Observed vs Expected
- Observed: the UI loaded with tRPC errors and repeated database connection failures; clicking “Create blank project” called `sandbox.fork` and failed on the `branches` query.
- Expected: local bypass should create and reopen a usable local project, keep the local project in the browser list, and allow OpenCodex chat without requiring Supabase/Postgres.

## Hypotheses
- [x] Auth context was bypassed, but read-only routers still queried the database unconditionally.

## Investigation Plan
- [x] Inspect server logs and trace the failing tRPC procedures.
- [x] Verify that the failures occur only when local bypass is enabled and the database is unavailable.

## Fix Plan
- [x] Return the synthetic local user from `user.get` when the database is unavailable.
- [x] Return an empty project list from `project.list` in local bypass mode.
- [x] Return no subscription from subscription read procedures in local bypass mode.
- [x] Recheck the app in the browser after a full reload.
- [x] Stop blank-project actions early in client-side local bypass mode with an actionable message.
- [x] Add deterministic local project, branch, canvas, and conversation fallbacks.
- [x] Persist local project cards with browser storage.
- [x] Skip CodeSandbox, IndexedDB, Git, deployment, and server persistence paths in local bypass mode.
- [x] Route local chat through OpenCodex with a local SDK key fallback.

## Regression Tests
- [x] Start the dev server with local bypass enabled and no Supabase/Postgres.
- [x] Create a blank project and open the editor.
- [x] Navigate back to `/projects` and reopen the local project from its card.
- [x] Send a short chat request and receive an OpenCodex response.
- [x] Open the Pages tab in the local editor without a CodeSandbox provider.
- [ ] Run the full workspace typecheck once all workspace dependencies are available.
- [ ] Verify persisted project creation/import separately with a configured database.

## Release Notes
- [x] Local development bypass now degrades cleanly when the local database is not running.

## Risks
- [x] Local bypass users cannot persist projects or subscriptions without a configured database.
- [x] The fallback is restricted to development mode and the explicit bypass flag.

## Rollout
- [x] Local-only code path; no production rollout intended.

## Follow-up: Pages tab provider error

- Reproduction: open the local editor and select Pages while
  `ONLOOK_LOCAL_AUTH_BYPASS=true`.
- Root cause: local mode deliberately leaves `SandboxManager.session.provider`
  empty, but page scanning still called `getRouterConfig()` and treated that
  state as an initialization failure.
- Fix: return an empty router configuration in local mode and make
  `PagesManager.scanPages()` render an empty page tree without touching the
  CodeSandbox provider.

## Follow-up: local editor loading and chat history

- Reproduction: reload the local project editor, then wait for the canvas and
  switch between Pages, Images, and Branches.
- Observed: the Luna iframe rendered, but the canvas stayed covered by the
  startup spinner because local mode never injects the remote preload script;
  local chat messages were also not read back after a reload.
- Fix: treat the local Luna iframe as ready without CodeSandbox preload state;
  persist local conversations and messages in browser storage; keep local
  conversation creation, update, and deletion client-side.
- Verified: the canvas loads after a full reload, Pages shows `No pages found`,
  Images shows the local folder tree and empty state, and Branches shows the
  local `main` branch without a console issue.

## Full local editor validation

- [x] Design mode opens the Luna preview without the startup overlay.
- [x] Code mode opens the local file tree and displays `package.json`.
- [x] Preview mode opens the Luna preview.
- [x] Layers panel opens without a frame-provider error.
- [x] Brand panel opens with local empty colors/fonts state.
- [x] Pages panel opens with an empty local route state.
- [x] Images panel opens with the local `Root/public` tree and empty state.
- [x] Branches panel opens and displays the local `main` branch.
- [x] A fresh browser-console check reports zero active errors after reload.

## Follow-up: local canvas bridge and panel functionality

- Reproduction: open the local editor after enabling the Luna preview and select
  Layers, or move the pointer over the canvas.
- Root cause: the local Luna page loaded the generated preload bundle as a
  classic script even though the bundle is an ES module, so it failed with
  `SyntaxError: Unexpected token 'export'`. The parent also registered the raw
  iframe before attaching the Penpal-backed view methods.
- Fix: load the preload bundle with `type="module"`, enable the local Penpal
  connection, and register the iframe only after its local/remote view methods
  have been attached.
- Verified: after a full reload the Layers tree contains the Luna DOM nodes;
  Brand, Pages, Images, Branches, Code, and Preview all open successfully, and
  the browser reports zero active console errors.

## Computer Use regression pass

- [x] Reopen the existing local project in the in-app browser.
- [x] Select a layer from the Layers tree and confirm the selection state.
- [x] Open Brand, Pages, Images, and Branches in sequence.
- [x] Confirm zero browser-console errors after the panel interactions.

## Follow-up: canvas gesture view registration

- Reproduction: reload the local editor, then click or move over the Luna
  canvas in Design mode.
- Root cause: `useImperativeHandle` could run before the iframe ref was mounted;
  because the ref object itself did not change, the frame store could retain an
  iframe without the Penpal view methods.
- Fix: track the mounted iframe as state, build the decorated `IFrameView` from
  that state, and register/deregister it from a dedicated effect. Local DOM
  nodes without source metadata are also ignored by chat context generation in
  bypass mode.
- Verified with Computer Use: clicking the canvas no longer produces
  `getElementAtLoc is not a function`, Layers displays the DOM tree, and the
  final browser-console error count is zero.

## Follow-up: local feature functionality

- [x] Pages now loads the persisted local `Luna` route and supports creating,
  renaming, duplicating, deleting, and selecting local routes without a
  database or sandbox provider. Selecting a synthetic route keeps the single
  local Luna preview mounted instead of navigating to a 404 route.
- [x] Selecting a DOM node in Layers updates the canvas selection and adds a
  local preview context to Chat, so local chat requests are not silently
  discarded when the node has no remote `oid` metadata.
- [x] Local Chat accepts a prompt, persists the user message, and starts the
  OpenCodex response flow with the selected DOM context.
- [x] Code opens the local file tree after `View Files` and displays
  `package.json` from the local project store.
- [x] Preview, Brand, Images, and Pages panels were exercised through the
  in-app browser; the Images panel exposes the local upload control and the
  correct `Root/public` empty state when no assets exist.
- [x] TypeScript validation and `git diff --check` pass after the changes.

## Follow-up: Brand panel in local mode

- Reproduction: open Brand in the local editor and manage brand colors while
  `ONLOOK_LOCAL_AUTH_BYPASS=true`.
- Root cause: `ThemeManager.getConfigPath()` intentionally returned no
  Tailwind/CSS files in local mode, so `scanConfig()` produced empty palettes
  and every Brand write was discarded.
- Fix: add a browser-persisted local theme store with seeded brand/default
  palettes and local implementations for add, rename, delete, duplicate, and
  color/default-color updates.
- Verified with Computer Use: default swatches render, a `Luna Accent` group
  can be created, the `Brand` group can be renamed to `Primary`, both survive
  a full reload, and the browser reports zero console errors.

## Follow-up: local overlay and chat metadata race

- Reproduction: reload a local project, open Layers, and select a Luna DOM
  node while the iframe bridge is still initializing.
- Root cause: local preview nodes have no source `oid`/`instanceId`, and the
  overlay could refresh during the short interval where the frame still held
  a raw iframe without the Penpal view methods.
- Fix: detect local projects from their `local-*` id as well as the bypass
  flag, omit metadata-less nodes from source-backed chat context, and make the
  overlay wait for `getElementByDomId` before refreshing selection rectangles.
- Verified with Computer Use after a full reload and Layers selection: the
  `aside` node remains selected, local chat context remains visible, and both
  reload and selection report zero browser-console errors.

## Full Computer Use feature matrix

- [x] Full reload: Luna preview mounts and the previous Chat conversation is
  restored from local storage.
- [x] Design/Layers: DOM tree loads, a real Luna node can be selected, and
  selection context appears in Chat without console errors.
- [x] Brand: seeded palettes render; custom group creation and rename persist
  after reload; light and dark mode toggles both work.
- [x] Pages: Luna and about routes load; local page creation, selection,
  context-menu actions, and deletion were exercised without a 404 or console
  error.
- [x] Images: Root/public navigation and the empty state render; the upload
  control is wired to the local image/video file picker.
- [x] Branches: the local `main` branch renders in the panel.
- [x] Code: the local file tree opens and `package.json` renders in the
  editor.
- [x] Preview: Luna Workspace and the Slack-style channel UI render after
  switching modes.
- [x] Final checks: Computer Use reported zero active browser-console errors;
  TypeScript and `git diff --check` both pass.

## Follow-up: local Settings and history errors

- Reproduction: open the user menu, navigate through Settings tabs, then open
  Versions on a `local-*` project. Domain and project settings queries emitted
  tRPC errors, and creating a backup attempted Git commands against a missing
  remote provider.
- Root cause: local bypass handled project/chat data but not the domain and
  project-settings routers. The local sandbox also returned before initializing
  its Git manager, leaving Versions without a usable history backend.
- Fix: local domain/settings queries now return safe local values; local project
  metadata and commands use an in-process local store; local Git history is
  persisted in browser storage and supports create, rename, restore, and reload.
- Verified with Computer Use: Account, Subscription, Site, Domain, Project,
  Versions, `/luna`, and About all open with zero errors; a backup was created,
  renamed, restored, and confirmed after reload. TypeScript and
  `git diff --check` pass.

## Follow-up: Luna interface polish

- Reproduction: open the local Luna preview and use the channel navigation,
  message search, and composer at desktop and narrow-screen sizes.
- Fix: strengthen the selected-channel state, add channel descriptions and an
  online indicator to the header, group the welcome content in a clear card,
  improve message hover/reaction affordances, add a useful empty-search state,
  and give the composer a focus state plus a mobile channel selector.
- Verified with Computer Use: the preview renders after reload; `design` can
  be selected from the channel list, search shows and clears the empty state,
  and sending a local smoke-test message updates the conversation. No active
  browser-console errors were reported. TypeScript and `git diff --check`
  pass.

## Follow-up: duplicate chat context keys

- Reproduction: reload a local project after adding the same Luna preview
  highlight more than once to a chat message.
- Root cause: chat message parts used visible text as React keys, while sent
  context pills also used display names/random render-time keys. Repeated
  highlight URLs could therefore collide during reconciliation.
- Fix: derive keys from the message id, context type, tool/text kind, and list
  index; remove redundant keys from pill component roots.
- Verified with Computer Use after a full reload: the local project and Luna
  preview load, and the browser reports zero console errors. TypeScript,
  launcher syntax, and `git diff --check` pass.

## Follow-up: local screenshot capture and chat model controls

- Reproduction: open a local project, wait for the debounced project preview
  screenshot, and observe `Failed to capture screenshot` when Firecrawl is not
  configured. The chat also offered no way to choose the OpenCodex model or
  reflection level.
- Root cause: local projects have a live iframe preview but no Firecrawl and
  Supabase storage pipeline; the model provider also ignored the requested
  model and always used `OPENCODEX_MODEL`.
- Fix: skip the server screenshot job for `local-*` projects, keep direct
  iframe capture available to chat, pass a validated model and reasoning
  effort through the chat request, and persist both controls in local storage.
- [x] Client TypeScript validation passes.
- [x] Computer Use confirms the model and reflection selectors render, change,
  persist after reload, and produce zero browser-console errors.
- [x] The automatic screenshot debounce completes without a screenshot error.

## Follow-up: iframe bridge reload race

- Reproduction: reload the local editor while the preview iframe is reconnecting
  and wait for a DOM mutation.
- Root cause: the fallback Penpal proxy had no enumerable methods, so copying it
  onto the iframe produced a view where `processDom` was undefined.
- Fix: install concrete fallback methods during bridge initialization and guard
  the layer refresh against an incomplete view.
- [x] Client TypeScript validation passes.
- [x] Full reload and the delayed screenshot capture report zero console errors.
