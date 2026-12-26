import { expect, test } from 'bun:test'

import { ref, toRaw } from 'vue'

import { aiModelSettings, replaceAIModelSettings } from '@/app/ai/models'
import { useModelRoleAssignments } from '@/app/ai/models/settings/assignments'

test('assignment adapter round-trips disabled and inherited roles', () => {
  const previous = structuredClone(toRaw(aiModelSettings.value))
  const design = aiModelSettings.value.models[0]
  const connection = aiModelSettings.value.connections[0]
  if (!design || !connection) throw new Error('Expected default model settings')
  // Agent models cannot be inherited, so use an API provider for this round-trip.
  connection.providerID = 'openai'
  design.connectionId = connection.id
  aiModelSettings.value.assignments.design = design.id
  const assignments = useModelRoleAssignments(
    ref({ modelRoleUseDesign: 'Use design', noModel: 'None' })
  )
  try {
    assignments.updateAssignment('review', '__none__')
    expect(aiModelSettings.value.assignments.review).toBeNull()
    expect(assignments.assignmentValue('review')).toBe('__none__')
    assignments.updateAssignment('review', '__design__')
    expect(aiModelSettings.value.assignments.review).toBe('design')
    expect(assignments.assignmentValue('review')).toBe('__design__')
    expect(assignments.optionsForRole('review').some((option) => option.value === '__none__')).toBe(
      true
    )
  } finally {
    replaceAIModelSettings(previous)
  }
})
