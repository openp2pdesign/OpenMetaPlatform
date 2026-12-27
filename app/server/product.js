// Loads the product's server code (imports/product/server.js), and gives
// server/methods.js what the product adds to the project methods: the hooks
// of its declaration (server.js's defineProduct). Every hook is optional: a
// product that doesn't declare one gets the default here.
import * as server from '/imports/product/server.js';
import { productDefinition } from '../lib/define_product.js';
import { productItems } from '../lib/product.js';
import { resolveActions } from '../lib/product_actions.js';

const product = productDefinition(server, 'server');

// The product's fields of a new project (createProject)
export const initialProject = product.initialProject || function() {
    return {};
};
// The product's fields that editProjectField can change
export const editableProjectFields = product.editableProjectFields || [];
// Removes the product's own documents of a project (deleteProject)
export const removeProjectData = product.removeProjectData || async function(projectId) {};
// What a new discussion is attached to, if it is one of the product's
// elements of this project: { description, icon }, or undefined
// (updateDiscussion). The product must look the element up in this project
// only, or a user could read another project's element through it.
export const discussionTarget = product.discussionTarget || async function(attachedTo, projectId) {
    return undefined;
};
// Records a discussion in the product's element (updateDiscussion)
export const discussionAdded = product.discussionAdded || async function(projectId, elementId, discussionId, writeOptions) {};
// The item operations' hooks (server/lib/items.js), platform 0.4:
// whether the user may do this to this item (after the platform's editor
// check; default: yes)
export const canEditItem = product.canEditItem || async function(userId, projectId, kind, op, itemId) {
    return true;
};
// The new item, as the product wants it written (addItem): e.g. ids of its
// own sub-elements. Default: unchanged.
export const prepareItem = product.prepareItem || async function(kind, item, context) {
    return item;
};
// The changes of an update, as the product wants them written (updateItem,
// after the permission check, before the write): it may refuse a field
// (throw), or add the fields that follow from the changed ones (e.g. OMD's
// contradiction level). context: { projectId, userId, item } (the item as it
// is now). Default: unchanged.
export const prepareChanges = product.prepareChanges || async function(kind, itemId, changes, context) {
    return changes;
};
// After each item write, in the same operation (before its version): the
// product keeps its own copy collections in step. It may return
// { fields: { field: { from, to } } }: fields of the item it derived and
// wrote itself (OMD: a contradiction's level), recorded in the same version
export const itemChanged = product.itemChanged || async function(change) {};
// What the product says about the list of a project's actions
// (server/lib/actions.js): the kinds' names and the fields the server fills
// in by itself. Checked here against its items, at startup
export const productActions = resolveActions(product.actions, productItems);
