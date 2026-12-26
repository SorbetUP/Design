import type { OnlookToken } from './types'

export type WorkspaceCheckSeverity = 'error' | 'warning'

export type WorkspaceCheckIssue = {
  id: string
  severity: WorkspaceCheckSeverity
  message: string
  nodeId?: string
}

export type WorkspaceCheckNode = {
  id: string
  type: string
  name: string
  parentId: string | null
  characters?: string
}

export type WorkspaceCheckToken = Pick<OnlookToken, 'name' | 'value'>

export function analyzeWorkspace(input: {
  nodes: WorkspaceCheckNode[]
  tokens: WorkspaceCheckToken[]
}): WorkspaceCheckIssue[] {
  const issues: WorkspaceCheckIssue[] = []
  const nodeIDs = new Set(input.nodes.map((node) => node.id))
  const componentNames = new Map<string, WorkspaceCheckNode>()

  for (const node of input.nodes) {
    if (node.parentId && !nodeIDs.has(node.parentId)) {
      issues.push({
        id: `orphan-${node.id}`,
        severity: 'error',
        message: `Le parent de « ${node.name || node.id} » est introuvable.`,
        nodeId: node.id
      })
    }
    if (node.type === 'TEXT' && !(node.characters ?? '').trim()) {
      issues.push({
        id: `empty-text-${node.id}`,
        severity: 'warning',
        message: `Le texte « ${node.name || node.id} » est vide.`,
        nodeId: node.id
      })
    }
    if (node.type === 'COMPONENT') {
      const previous = componentNames.get(node.name)
      if (previous && node.name.trim()) {
        issues.push({
          id: `duplicate-component-${node.id}`,
          severity: 'warning',
          message: `Le composant « ${node.name} » existe déjà (${previous.id}).`,
          nodeId: node.id
        })
      } else if (node.name.trim()) {
        componentNames.set(node.name, node)
      }
    }
  }

  const tokenNames = new Set<string>()
  for (const token of input.tokens) {
    const name = token.name.trim()
    if (!name || !token.value.trim()) {
      issues.push({
        id: `invalid-token-${token.name}`,
        severity: 'error',
        message: 'Un design token doit avoir un nom et une valeur.'
      })
    } else if (tokenNames.has(name)) {
      issues.push({
        id: `duplicate-token-${name}`,
        severity: 'warning',
        message: `Le token « ${name} » est défini plusieurs fois.`
      })
    } else {
      tokenNames.add(name)
    }
  }

  return issues
}
