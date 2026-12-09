// The item operations as methods (platform 0.4), for any product that
// declares its item arrays (defineProduct's `items`): a product's UI calls
// them directly, without methods of its own. Each one checks the user
// (server/lib/items.js) and returns { status: 'ok' | 'conflict' | 'not-found', ... }.
//   Meteor.call('addItem', projectId, kind, item, { parentId, at })
//   Meteor.call('updateItem', projectId, kind, itemId, { field: { from, to } })
//   Meteor.call('removeItem', projectId, kind, itemId)
//   Meteor.call('moveItem', projectId, kind, itemId, { parentId, at, fields })
//   Meteor.call('updateProjectFields', projectId, { field: { from, to } })
import { addItem, updateItem, removeItem, moveItem, updateProjectFields } from './lib/items.js';

Meteor.methods({
    'addItem': function(projectId, kind, item, options) {
        return addItem(this.userId, projectId, kind, item, options || {});
    },
    'updateItem': function(projectId, kind, itemId, changes) {
        return updateItem(this.userId, projectId, kind, itemId, changes);
    },
    'removeItem': function(projectId, kind, itemId) {
        return removeItem(this.userId, projectId, kind, itemId);
    },
    'moveItem': function(projectId, kind, itemId, options) {
        return moveItem(this.userId, projectId, kind, itemId, options || {});
    },
    'updateProjectFields': function(projectId, changes) {
        return updateProjectFields(this.userId, projectId, changes);
    }
});
