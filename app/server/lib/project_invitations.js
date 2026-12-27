// The history of a project's invitations: one document for each person added
// to or removed from its invited users (updateInvitedUsersToProject). The
// InvitedUsersToProjects document says who is invited now; this says who
// invited or removed whom, and when, for the project's actions
// (server/lib/actions.js).
//   { projectId, action: 'invited' | 'removed', userId, byUserId, date, position }
// (position: the order within one save.) On the server only: never published,
// no client writes.
import { Mongo } from 'meteor/mongo';

export const ProjectInvitations = new Mongo.Collection('projectInvitations');

ProjectInvitations.deny({
    insert: () => true,
    update: () => true,
    remove: () => true
});

Meteor.startup(async function() {
    await ProjectInvitations.createIndexAsync({ projectId: 1, date: 1 });
});

const idsOf = users => Array.from(new Set((users || []).map(user => user && user.userId).filter(Boolean)));

// Records the difference between two lists of invited users ([{ userId }]):
// nothing for the same people
export const recordInvitations = async function(projectId, byUserId, before, after) {
    const old = idsOf(before);
    const now = idsOf(after);
    const date = new Date();
    const changes = old.filter(id => !now.includes(id)).map(id => ['removed', id])
        .concat(now.filter(id => !old.includes(id)).map(id => ['invited', id]));
    for (const [position, [action, userId]] of changes.entries()) {
        await ProjectInvitations.insertAsync({
            projectId: projectId,
            action: action,
            userId: userId,
            byUserId: byUserId,
            date: date,
            position: position
        });
    }
};

// Removes a project's records (deleteProject)
export const removeProjectInvitations = function(projectId) {
    return ProjectInvitations.removeAsync({ projectId: projectId });
};
