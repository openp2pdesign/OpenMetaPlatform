// The server-only part of imports/platform/api.js
export { saveProjectChange } from './save_project_change.js';
export { editProject } from './edit_project.js';
export { autoValueContext, updateProjectAsync } from './auto_value_context.js';
export { canEditProject, canReadProject, requireLoggedIn, requireProjectEditor, requireProjectReader, requireProjectOwnerOrAdmin } from './permissions.js';
export { publishProjectDocuments } from './project_publications.js';
export { autocompleteCursor, publishProjectAutocomplete } from './autocomplete.js';
export { addItem, updateItem, removeItem, moveItem, updateProjectFields, findItem } from './items.js';
export { recordVersion, projectVersions, COALESCE_MS } from './versions.js';
