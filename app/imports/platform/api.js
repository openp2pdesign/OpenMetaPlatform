// The platform's API for the product: the only platform module that product
// code (imports/product/) imports. It re-exports the pieces products can rely
// on; anything else in the app may change without notice.
import { Meteor } from 'meteor/meteor';
// Translations: i18n.__(key), and {{_ "key"}} in templates
export { i18n } from 'meteor/universe:i18n';

// The version of this API (major.minor). A product says which one it was
// written for in its product.json ("platform"); lib/product.js checks it.
export const platformVersion = '0.4';

// Client and server
// The product's declaration: each entry file ends with
// export default defineProduct({ ... }) (lib/define_product.js)
export { defineProduct } from '/lib/define_product.js';
export { Projects, ProjectSchema } from '/lib/collections/projects.js';
export { Settings } from '/lib/collections/settings.js';
export { Discussions } from '/lib/collections/discussions.js';
export { autoValueUsername } from '/lib/collections/auto_values.js';
// The version history (0.4: its own collection, no longer project.versions)
export { ProjectVersions } from '/lib/collections/project_versions.js';
// Who has a project open and what they are editing (0.4, server/presence.js)
export { ProjectPresence } from '/lib/collections/project_presence.js';

// Server only (undefined on the client)
const server = Meteor.isServer ? require('/server/lib/platform_api.js') : {};
export const editProject = server.editProject;
export const saveProjectChange = server.saveProjectChange;
export const autoValueContext = server.autoValueContext;
export const updateProjectAsync = server.updateProjectAsync;
export const canEditProject = server.canEditProject;
export const canReadProject = server.canReadProject;
export const requireLoggedIn = server.requireLoggedIn;
export const requireProjectEditor = server.requireProjectEditor;
export const requireProjectReader = server.requireProjectReader;
// A publication of what belongs to projects, limited to the ones the user
// can read: publishProjectDocuments(this, projectId => [cursors])
export const publishProjectDocuments = server.publishProjectDocuments;
export const requireProjectOwnerOrAdmin = server.requireProjectOwnerOrAdmin;
export const autocompleteCursor = server.autocompleteCursor;
// Item operations (0.4): one item of a declared item array (defineProduct's
// items), or the project's own fields, with a per-field check; each returns
// { status: 'ok' | 'conflict' | 'not-found', ... } (server/lib/items.js).
// Also methods of the same names (server/item_methods.js).
export const addItem = server.addItem;
export const updateItem = server.updateItem;
export const removeItem = server.removeItem;
export const moveItem = server.moveItem;
export const updateProjectFields = server.updateProjectFields;
export const findItem = server.findItem;
// Versions: recordVersion(userId, projectId, entry), projectVersions(projectId)
export const recordVersion = server.recordVersion;
export const projectVersions = server.projectVersions;
export const COALESCE_MS = server.COALESCE_MS;
// An autocomplete search among the documents of the projects the user can read
export const publishProjectAutocomplete = server.publishProjectAutocomplete;

// Client only (undefined on the server)
const client = Meteor.isClient ? require('/client/lib/platform_api.js') : {};
export const tabTooltips = client.tabTooltips;
export const inlineDateTimePicker = client.inlineDateTimePicker;
export const pickedDate = client.pickedDate;
export const dateTimeWidget = client.dateTimeWidget;
export const Tables = client.Tables;
export const Modal = client.Modal;
// The project of the current project page, reactive (undefined elsewhere)
export const currentProject = client.currentProject;
export const currentProjectId = client.currentProjectId;
// The id of the item selected in the shell's Details tab, or null (reactive)
export const selectedItemId = client.selectedItemId;
// Presence (0.4, client/lib/presence.js): editorsOf(itemId, field) the other
// users editing a field now, whoIsHere(), userColor(userId),
// setEditing(key, [{ itemId, field }]), presenceMarkers(template, { itemId, root })
export const editorsOf = client.editorsOf;
export const whoIsHere = client.whoIsHere;
export const userColor = client.userColor;
export const setEditing = client.setEditing;
export const presenceMarkers = client.presenceMarkers;
// The form rules (0.4, client/lib/form_session.js): formSession(template,
// { projectId, kind, itemId, read, root }) copies the values when the form
// opens, never overwrites what the user types, updates the other fields
// live, saves { field: { from, to } } and shows conflicts with a choice
export const formSession = client.formSession;
// Redraws from reactive data (0.4, client/lib/redraw.js): redrawFrom(template,
// { data, draw, keep, restore }) draws in the template's autorun (it stops
// with the page), only when data() changes, keeping zoom, pan and selection;
// zoomKeeper(d3, { listen, target, zoom }) gives keep and restore for d3-zoom
export const redrawFrom = client.redrawFrom;
export const zoomKeeper = client.zoomKeeper;
