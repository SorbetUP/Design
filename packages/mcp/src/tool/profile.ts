/**
 * Tools an agent needs to read a design, reuse its components and variables, and build screens.
 * Every listed tool costs context on each session, so the rest is opt-in.
 */
export const COMPACT_TOOLS: readonly string[] = [
  'list_documents',
  'get_page_tree',
  'get_node',
  'find_nodes',
  'get_selection',
  'get_jsx',
  'get_components',
  'list_libraries',
  'list_variables',
  'list_pages',
  'switch_page',
  'create_page',
  'render',
  'update_node',
  'batch_update',
  'set_layout',
  'set_constraints',
  'set_fill',
  'set_text',
  'reparent_node',
  'delete_node',
  'create_component',
  'create_instance',
  'insert_library_component',
  'create_collection',
  'create_variable',
  'set_variable',
  'bind_variable',
  'search_icons',
  'insert_icon',
  'export_image',
  'save_file',
  'get_codegen_prompt'
]

export function toolsOutsideCompactProfile(names: readonly string[]): string[] {
  const compact = new Set(COMPACT_TOOLS)
  return names.filter((name) => !compact.has(name))
}
