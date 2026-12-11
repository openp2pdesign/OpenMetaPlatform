// The version history of the projects, one document per version (platform
// 0.4; until 0.3 it was the `versions` array of the project document).
//
// A version is either
// - an operation (op): what one item operation or field update did, built
//   from the operation itself (server/lib/items.js), so that nobody else's
//   write can get into it:
//     { op: 'add' | 'update' | 'remove' | 'move', kind, itemId, parentId,
//       fields: { <field>: { from, to } }, item, from, to, cascade }
//   (cascade: a removal's dependent items, removed with it in the same
//   operation, [{ kind, itemId, parentId, item }])
//   (kind 'project' for the project's own fields, server/lib/items.js
//   updateProjectFields), or
// - a diff: the deep-diff between the project before and after a change made
//   with editProject (a JSON string, as before 0.4).
// Every version has projectId, number (1, 2, 3... per project, unique: see
// server/lib/versions.js), id, updatedAt, updatedAtBy, updatedAtByID.
//
// Written by the server only; read through the projectVersions publication,
// by the project's readers (server/publish.js).
import { Mongo } from 'meteor/mongo';

export const ProjectVersions = new Mongo.Collection('projectVersions');

if (Meteor.isServer) {
    ProjectVersions.deny({
        insert: () => true,
        update: () => true,
        remove: () => true
    });
}
