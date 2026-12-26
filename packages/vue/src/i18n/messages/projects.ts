import { params } from '@nanostores/i18n'

import { i18n } from '#vue/i18n/create'

export const projectMessageDefaults = {
  title: 'Projects',
  newProject: 'New project',
  search: 'Search',
  sortRecent: 'Last edited',
  sortName: 'Name',
  sort: 'Sort projects',
  open: 'Open',
  more: 'More actions',
  rename: 'Rename',
  duplicate: 'Duplicate',
  delete: 'Delete',
  cancel: 'Cancel',
  create: 'Create',
  save: 'Save',
  name: 'Name',
  namePlaceholder: 'Untitled project',
  screen: 'Screen',
  web: 'Web',
  desktop: 'Desktop',
  tablet: 'Tablet',
  mobile: 'Mobile',
  emptyTitle: 'No projects yet',
  emptyDescription: 'Create a project to start designing.',
  noResults: 'No project matches your search.',
  deleteTitle: 'Delete this project?',
  deleteDescription: params('“{name}” and its pages will be removed from this device.'),
  editedNow: 'Edited just now',
  edited: params('Edited {time}'),
  openFile: 'Open editor',
  settings: 'Settings',
  saveFailed: 'The project could not be saved.',
  loadFailed: 'The project could not be opened.'
} as const

export const projectMessages = i18n('projects', projectMessageDefaults)
