import { useLocalStorage } from '@vueuse/core'
import { shallowRef } from 'vue'

import { projectDatabase } from './database'
import { readLegacyProjects } from './legacy'
import type { Project, ProjectDevice } from './types'

/** Every project on this device, most recently edited first. */
export const projects = shallowRef<Project[]>([])

const legacyImported = useLocalStorage('open-pencil:projects-imported', false)
let loading: Promise<void> | null = null

function publish(list: Project[]): void {
  projects.value = [...list].sort((a, b) => b.updatedAt - a.updatedAt)
}

async function readProjects(): Promise<void> {
  const database = await projectDatabase()
  if (!legacyImported.value) {
    const transaction = database.transaction('projects', 'readwrite')
    for (const project of readLegacyProjects()) {
      if (!(await transaction.store.get(project.id))) await transaction.store.put(project)
    }
    await transaction.done
    legacyImported.value = true
  }
  publish(await database.getAll('projects'))
}

export function loadProjects(): Promise<void> {
  loading ??= readProjects().catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

export function findProject(projectId: string): Project | undefined {
  return projects.value.find((project) => project.id === projectId)
}

export function projectPath(projectId: string): string {
  return `/project/${encodeURIComponent(projectId)}`
}

async function putProject(project: Project): Promise<void> {
  const database = await projectDatabase()
  await database.put('projects', project)
  publish([project, ...projects.value.filter((entry) => entry.id !== project.id)])
}

function newProjectId(name: string): string {
  const slug = name
    .toLocaleLowerCase('en-US')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  // The random suffix keeps a new project from ever picking up a deleted one's data.
  return `${slug || 'project'}-${crypto.randomUUID().slice(0, 8)}`
}

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ') || 'Untitled project'
}

export async function createProject(name: string, device: ProjectDevice = 'web'): Promise<Project> {
  await loadProjects()
  const now = Date.now()
  const project: Project = {
    id: newProjectId(cleanName(name)),
    name: cleanName(name),
    device,
    createdAt: now,
    updatedAt: now
  }
  await putProject(project)
  return project
}

export async function renameProject(projectId: string, name: string): Promise<void> {
  const project = findProject(projectId)
  if (!project || !name.trim()) return
  await putProject({ ...project, name: cleanName(name) })
}

export async function duplicateProject(projectId: string): Promise<Project | null> {
  const source = findProject(projectId)
  if (!source) return null
  const copy = await createProject(`${source.name} copy`, source.device)
  const document = await readDocument(projectId)
  if (document) await (await projectDatabase()).put('documents', document, copy.id)
  const duplicated = { ...copy, thumbnail: source.thumbnail }
  await putProject(duplicated)
  return duplicated
}

export async function deleteProject(projectId: string): Promise<void> {
  const database = await projectDatabase()
  await database.delete('projects', projectId)
  await database.delete('documents', projectId)
  publish(projects.value.filter((project) => project.id !== projectId))
}

export async function readDocument(projectId: string): Promise<Uint8Array | null> {
  return (await (await projectDatabase()).get('documents', projectId)) ?? null
}

export async function writeDocument(
  projectId: string,
  document: Uint8Array,
  thumbnail?: string
): Promise<void> {
  await (await projectDatabase()).put('documents', document, projectId)
  const project = findProject(projectId)
  // A project deleted while its last save was in flight stays deleted.
  if (!project) return
  await putProject({ ...project, updatedAt: Date.now(), thumbnail: thumbnail ?? project.thumbnail })
}

export function resetProjectsForTests(): void {
  loading = null
  legacyImported.value = false
  projects.value = []
}
