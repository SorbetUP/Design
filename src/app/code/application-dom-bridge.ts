export const APPLICATION_DOM_BRIDGE_PROTOCOL = 'open-pencil-dom-bridge'
export const APPLICATION_DOM_BRIDGE_VERSION = 1
export const APPLICATION_DOM_BRIDGE_MAX_BINDINGS = 256
export const APPLICATION_DOM_BRIDGE_MAX_SELECTOR_LENGTH = 512
export const APPLICATION_DOM_BRIDGE_MAX_SNIPPET_BYTES = 32 * 1024
export const APPLICATION_DOM_BRIDGE_MAX_MESSAGE_CHARS = 1024
export const APPLICATION_DOM_BRIDGE_MAX_MESSAGES_PER_SECOND = 20
export const APPLICATION_DOM_BRIDGE_MAX_DIAGNOSTICS_PER_SECOND = 32

export type ApplicationDOMBridgeBinding = {
  designNodeId: string
  runtimeSelector: string
}

export type ApplicationDOMBridgeDiagnosticCode =
  | 'invalid-selector'
  | 'unmatched'
  | 'ambiguous'
  | 'element-collision'

export type ApplicationDOMBridgeMessage =
  | {
      protocol: typeof APPLICATION_DOM_BRIDGE_PROTOCOL
      version: typeof APPLICATION_DOM_BRIDGE_VERSION
      type: 'ready'
      nonce: string
      generation: number
    }
  | {
      protocol: typeof APPLICATION_DOM_BRIDGE_PROTOCOL
      version: typeof APPLICATION_DOM_BRIDGE_VERSION
      type: 'select'
      nonce: string
      generation: number
      designNodeId: string
    }
  | {
      protocol: typeof APPLICATION_DOM_BRIDGE_PROTOCOL
      version: typeof APPLICATION_DOM_BRIDGE_VERSION
      type: 'diagnostic'
      nonce: string
      generation: number
      designNodeId: string
      code: ApplicationDOMBridgeDiagnosticCode
    }

export type ApplicationDOMBridgeExpectation = {
  nonce: string
  generation: number
}

const DIAGNOSTIC_CODES = new Set<ApplicationDOMBridgeDiagnosticCode>([
  'invalid-selector',
  'unmatched',
  'ambiguous',
  'element-collision'
])

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  let count = 0
  for (const key in value) {
    if (Object.hasOwn(value, key)) {
      if (!keys.includes(key)) return false
      count++
      if (count > keys.length) return false
    }
  }
  return count === keys.length && keys.every((key) => Object.hasOwn(value, key))
}

function isMessageRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseApplicationDOMBridgeMessage(
  value: unknown,
  expected: ApplicationDOMBridgeExpectation
): ApplicationDOMBridgeMessage | null {
  if (!isMessageRecord(value)) return null
  const message = value
  if (!hasExpectedSession(message, expected)) return null

  if (message.type === 'ready') return parseReadyMessage(message)
  if (message.type === 'select') return parseSelectMessage(message)
  if (message.type === 'diagnostic') return parseDiagnosticMessage(message)
  return null
}

function hasExpectedSession(
  message: Record<string, unknown>,
  expected: ApplicationDOMBridgeExpectation
): boolean {
  return (
    message.protocol === APPLICATION_DOM_BRIDGE_PROTOCOL &&
    message.version === APPLICATION_DOM_BRIDGE_VERSION &&
    message.nonce === expected.nonce &&
    message.generation === expected.generation
  )
}

const BASE_MESSAGE_KEYS = ['protocol', 'version', 'type', 'nonce', 'generation'] as const

function hasBoundedSerializedMessage(message: Record<string, unknown>): boolean {
  return JSON.stringify(message).length <= APPLICATION_DOM_BRIDGE_MAX_MESSAGE_CHARS
}

function parseReadyMessage(message: Record<string, unknown>): ApplicationDOMBridgeMessage | null {
  return hasExactKeys(message, BASE_MESSAGE_KEYS) && hasBoundedSerializedMessage(message)
    ? (message as ApplicationDOMBridgeMessage)
    : null
}

function parseSelectMessage(message: Record<string, unknown>): ApplicationDOMBridgeMessage | null {
  if (!hasExactKeys(message, [...BASE_MESSAGE_KEYS, 'designNodeId'])) return null
  if (
    typeof message.designNodeId !== 'string' ||
    message.designNodeId.length === 0 ||
    message.designNodeId.length > 256 ||
    !hasBoundedSerializedMessage(message)
  ) {
    return null
  }
  return message as ApplicationDOMBridgeMessage
}

function parseDiagnosticMessage(
  message: Record<string, unknown>
): ApplicationDOMBridgeMessage | null {
  if (!hasExactKeys(message, [...BASE_MESSAGE_KEYS, 'designNodeId', 'code'])) return null
  if (
    typeof message.designNodeId !== 'string' ||
    message.designNodeId.length === 0 ||
    message.designNodeId.length > 256 ||
    typeof message.code !== 'string' ||
    message.code.length > 64 ||
    !hasBoundedSerializedMessage(message)
  ) {
    return null
  }
  return DIAGNOSTIC_CODES.has(message.code as ApplicationDOMBridgeDiagnosticCode)
    ? (message as ApplicationDOMBridgeMessage)
    : null
}

export function validateApplicationDOMBridgeBindings(
  bindings: readonly ApplicationDOMBridgeBinding[]
): ApplicationDOMBridgeBinding[] | null {
  if (bindings.length === 0 || bindings.length > APPLICATION_DOM_BRIDGE_MAX_BINDINGS) return null
  const nodeIds = new Set<string>()
  const normalized: ApplicationDOMBridgeBinding[] = []
  for (const binding of bindings) {
    const { designNodeId, runtimeSelector } = binding
    if (
      !designNodeId ||
      designNodeId.length > 256 ||
      !runtimeSelector.trim() ||
      runtimeSelector.length > APPLICATION_DOM_BRIDGE_MAX_SELECTOR_LENGTH ||
      nodeIds.has(designNodeId)
    ) {
      return null
    }
    nodeIds.add(designNodeId)
    normalized.push({ designNodeId, runtimeSelector })
  }
  return normalized
}

/** Generate a user-installed, framework-neutral bridge. No source paths or symbols are included. */
export function generateApplicationDOMBridgeSnippet(
  bindings: readonly ApplicationDOMBridgeBinding[],
  allowedParentOrigins: readonly string[]
): string | null {
  const normalizedBindings = validateApplicationDOMBridgeBindings(bindings)
  const origins = [...new Set(allowedParentOrigins.map((origin) => origin.trim()).filter(Boolean))]
  if (!normalizedBindings || origins.length === 0 || origins.length > 8) return null
  if (
    origins.some((origin) => {
      try {
        const url = new URL(origin)
        if (url.username || url.password || url.search || url.hash) return true
        if (url.protocol === 'tauri:') {
          return origin !== 'tauri://localhost' || url.hostname !== 'localhost'
        }
        return url.origin !== origin || !['http:', 'https:'].includes(url.protocol)
      } catch {
        return true
      }
    })
  ) {
    return null
  }

  const config = JSON.stringify({ bindings: normalizedBindings, allowedParentOrigins: origins })
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  const source = `(() => {
  const protocol = ${JSON.stringify(APPLICATION_DOM_BRIDGE_PROTOCOL)};
  const version = ${APPLICATION_DOM_BRIDGE_VERSION};
  const config = ${config};
  if (typeof window.__openPencilDomBridgeDispose === 'function') window.__openPencilDomBridgeDispose();
  const sessions = new Map();
  const diagnosticsSent = new Set();
  const diagnosticQueue = [];
  let diagnosticTimer = 0;
  const allowedCodes = new Set(['invalid-selector', 'unmatched', 'ambiguous', 'element-collision']);
  const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).sort().join('|') === [...keys].sort().join('|');
  const baseKeys = ['protocol', 'version', 'type', 'nonce', 'generation'];
  function send(session, type, extra = {}) {
    window.parent.postMessage({ protocol, version, type, nonce: session.nonce, generation: session.generation, ...extra }, session.parentOrigin);
  }
  function flushDiagnostics() {
    diagnosticTimer = 0;
    const session = [...sessions.values()].at(-1);
    if (!session || diagnosticQueue.length === 0) return;
    const diagnostic = diagnosticQueue.shift();
    send(session, 'diagnostic', diagnostic);
    if (diagnosticQueue.length > 0) diagnosticTimer = window.setTimeout(flushDiagnostics, 60);
  }
  function report(session, binding, code) {
    const key = session.generation + ':' + binding.designNodeId + ':' + code;
    if (diagnosticsSent.has(key)) return;
    diagnosticsSent.add(key);
    diagnosticQueue.push({ designNodeId: binding.designNodeId, code });
    if (!diagnosticTimer) diagnosticTimer = window.setTimeout(flushDiagnostics, 60);
  }
  function matchingElements(binding, session) {
    try {
      const matches = document.querySelectorAll(binding.runtimeSelector);
      if (matches.length === 0) report(session, binding, 'unmatched');
      else if (matches.length > 1) report(session, binding, 'ambiguous');
      return matches;
    } catch {
      report(session, binding, 'invalid-selector');
      return null;
    }
  }
  function handleClick(event) {
    const session = [...sessions.values()].at(-1);
    if (!session) return;
    const path = event.composedPath().filter((item) => item instanceof Element);
    for (const element of path) {
      const hits = [];
      for (const binding of config.bindings) {
        let matches;
        try {
          if (!element.matches(binding.runtimeSelector)) continue;
          matches = matchingElements(binding, session);
        } catch {
          report(session, binding, 'invalid-selector');
          continue;
        }
        if (!matches || matches.length !== 1 || matches[0] !== element) continue;
        hits.push(binding);
      }
      if (hits.length > 1) {
        for (const binding of hits) report(session, binding, 'element-collision');
        return;
      }
      if (hits.length === 1) {
        send(session, 'select', { designNodeId: hits[0].designNodeId });
        return;
      }
    }
  }
  function handleMessage(event) {
    if (event.source !== window.parent || !config.allowedParentOrigins.includes(event.origin)) return;
    const message = event.data;
    if (!exactKeys(message, [...baseKeys]) || message.protocol !== protocol || message.version !== version ||
        message.type !== 'challenge' || typeof message.nonce !== 'string' || message.nonce.length < 16 ||
        !Number.isSafeInteger(message.generation)) return;
    const session = { nonce: message.nonce, generation: message.generation, parentOrigin: event.origin };
    if (diagnosticTimer) window.clearTimeout(diagnosticTimer);
    diagnosticTimer = 0;
    diagnosticQueue.length = 0;
    diagnosticsSent.clear();
    sessions.set(session.generation, session);
    while (sessions.size > 1) sessions.delete(sessions.keys().next().value);
    send(session, 'ready');
    for (const binding of config.bindings) matchingElements(binding, session);
  }
  window.addEventListener('message', handleMessage);
  document.addEventListener('click', handleClick, { capture: true, passive: true });
  window.__openPencilDomBridgeDispose = () => {
    window.removeEventListener('message', handleMessage);
    document.removeEventListener('click', handleClick, { capture: true });
    if (diagnosticTimer) window.clearTimeout(diagnosticTimer);
    diagnosticTimer = 0;
    diagnosticQueue.length = 0;
    sessions.clear();
    diagnosticsSent.clear();
  };
})();`
  return new TextEncoder().encode(source).byteLength <= APPLICATION_DOM_BRIDGE_MAX_SNIPPET_BYTES
    ? source
    : null
}
