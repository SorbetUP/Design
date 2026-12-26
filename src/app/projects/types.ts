export type ProjectDevice = 'web' | 'desktop' | 'tablet' | 'mobile'

export interface Project {
  id: string
  name: string
  /** Screen size of the board a new project starts with. */
  device: ProjectDevice
  createdAt: number
  updatedAt: number
  /** Small data URL preview of the first board. */
  thumbnail?: string
}
