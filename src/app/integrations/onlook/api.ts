import { type JSONRequestInit, normalizeServerURL, requestJSON } from '@/app/http/json'

/** JSON request against a workspace server. */
export function workspaceRequest(
  serverURL: string,
  path: string,
  init: JSONRequestInit = {}
): Promise<unknown> {
  return requestJSON(`${normalizeServerURL(serverURL)}${path}`, init)
}
