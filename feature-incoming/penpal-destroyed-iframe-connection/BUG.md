# Penpal destroyed iframe connection

- Request: Fix processDom() failed due to destroyed connection during FrameComponent cleanup
- Level: medium
- Date: 2026-09-15
- Slug: penpal-destroyed-iframe-connection

## Summary
- [x] Penpal can finish its connection promise after the iframe component has started unmounting.
- [x] The late `processDom()` call then rejects against a destroyed bridge and surfaces a console error.

## Repro Steps
- [x] Open a project with an iframe preview.
- [x] Reload the frame or navigate away while the preview is still connecting.
- [x] Observe `Method call processDom() failed due to destroyed connection`.

## Environment
- [x] Next.js 16.0.7, Turbopack, Penpal iframe bridge, local development mode.

## Observed vs Expected
- Observed: asynchronous Penpal setup continues after cleanup and calls methods on a destroyed connection.
- Expected: stale connection promises are ignored and iframe cleanup is silent.

## Hypotheses
- [x] The connection promise has no lifecycle guard and its initial remote calls are not awaited or caught.

## Investigation Plan
- [x] Inspect connection creation, promise resolution, reload, and unmount paths in `FrameComponent`.

## Fix Plan
- [x] Track component disposal and the active connection identity.
- [x] Ignore stale promise completions after reload/unmount.
- [x] Await initial Penpal calls as one guarded promise and report only current-connection failures.

## Regression Tests
- [x] Run TypeScript validation.
- [x] Reload and unmount the frame during browser verification without a Penpal destroyed-connection error.

## Release Notes
- [x] Prevents stale iframe bridges from producing console errors during frame reloads and navigation.

## Risks
- [x] A slow but valid connection may be discarded when a newer iframe connection replaces it.

## Rollout
- [x] No migration required. The change is isolated to iframe bridge lifecycle handling.
