// Who may call which method, and who may read which project. Each check
// throws Meteor.Error('not-authorized') and is called first in the method,
// with the method's this.userId.
//
// - Read a project and everything that belongs to it (its discussions,
//   stats, invitations, chat, the product's documents): an admin, its owner
//   or a user invited to it (canReadProject). Anonymous users read no
//   project. Publications use server/lib/project_publications.js.
// - Anonymous users can call no method except the account ones.
// - Create a project: any logged-in user.
// - Edit a project: an admin, its owner (project.createdByID) or a user
//   invited to it (its InvitedUsersToProjects document). project.users is
//   only the history of who edited it: it gives no rights.
// - Delete a project, change who is invited: its owner or an admin.
// - Admin methods: admins only. A user's profile: the user or an admin.
// - There is always an admin: the last one is not removed, by nobody.
import { Projects } from '../../lib/collections/projects.js';
import { InvitedUsersToProjects } from '../../lib/collections/invited_users_to_projects.js';

const notAuthorized = function(message) {
    return new Meteor.Error('not-authorized', message);
};

export const isAdmin = async function(userId) {
    return !!userId && await Roles.userIsInRoleAsync(userId, 'admin');
};

// Throws unless a user is logged in.
export const requireLoggedIn = function(userId) {
    if (!userId) {
        throw notAuthorized('You must be logged in.');
    }
};

// Throws unless the user calling the method is an admin.
export const requireAdmin = async function(userId) {
    if (!userId || !await Roles.userIsInRoleAsync(userId, 'admin')) {
        throw notAuthorized('Only admins can do this.');
    }
};

// Takes away the admin role of a user, or the user (remove() does it), unless
// that is the last admin: 'last-admin'. One at a time, and the caller's own
// role is checked when its turn comes: two admins who remove each other at the
// same moment can't both do it. The queue is in this process: the app runs as
// one (docker-compose.yml).
let removals = Promise.resolve();
export const removeUnlessLastAdmin = function(userId, targetUserId, remove) {
    const removal = removals.then(async function() {
        await requireAdmin(userId);
        if (await isAdmin(targetUserId)) {
            const others = (await Meteor.roleAssignment.find({ 'role._id': 'admin' }).fetchAsync())
                .map(assignment => assignment.user._id).filter(id => id !== targetUserId);
            // Only users who exist: a role may be left of one who doesn't
            if (!await Meteor.users.findOneAsync({ '_id': { $in: others } }, { fields: { '_id': 1 } })) {
                throw new Meteor.Error('last-admin', 'This is the only admin. Make another person admin first.');
            }
        }
        await remove();
    });
    removals = removal.catch(() => {});
    return removal;
};

// Throws unless the user calling the method is the user to change, or an admin.
export const requireSelfOrAdmin = async function(userId, targetUserId) {
    if (!userId || (userId !== targetUserId && !await Roles.userIsInRoleAsync(userId, 'admin'))) {
        throw notAuthorized('You can only change your own profile.');
    }
};

// The owner of the project, or undefined if there is no such project
const projectOwner = async function(projectId) {
    const project = await Projects.findOneAsync({
        '_id': projectId
    }, {
        fields: {
            'createdByID': 1
        }
    });
    return project ? project.createdByID : undefined;
};

// Whether the user is an admin, the project's owner or invited to it
const isProjectMember = async function(userId, projectId) {
    if (!userId || typeof projectId !== 'string') {
        return false;
    }
    if (await isAdmin(userId)) {
        return true;
    }
    if (await projectOwner(projectId) === userId) {
        return true;
    }
    const invited = await InvitedUsersToProjects.findOneAsync({
        'projectId': projectId,
        'users.userId': userId
    }, {
        fields: {
            '_id': 1
        }
    });
    return !!invited;
};

// Whether the user can read the project and what belongs to it: admin,
// owner or invited. (The same people as canEditProject today: a read-only
// role would be added here.)
export const canReadProject = isProjectMember;

// Whether the user can edit the project: admin, owner or invited.
export const canEditProject = isProjectMember;

// Throws unless the user can read the project.
export const requireProjectReader = async function(userId, projectId) {
    requireLoggedIn(userId);
    if (!await canReadProject(userId, projectId)) {
        throw notAuthorized('You cannot see this project.');
    }
};

// The ids of the projects the user can read, now (not reactive: publications
// use project_publications.js), or null for an admin, who reads all of them.
// An anonymous user: none.
export const readableProjectIds = async function(userId) {
    if (!userId) {
        return [];
    }
    if (await isAdmin(userId)) {
        return null;
    }
    const owned = await Projects.find({
        'createdByID': userId
    }, {
        fields: { '_id': 1 }
    }).fetchAsync();
    const invited = await InvitedUsersToProjects.find({
        'users.userId': userId
    }, {
        fields: { 'projectId': 1 }
    }).fetchAsync();
    return Array.from(new Set(owned.map(p => p._id).concat(invited.map(i => i.projectId))));
};

// The ids of the users who share a project with the user (the owners and
// invited users of the projects they can read) and the user, now; null for
// an admin (everyone), [] for an anonymous user.
export const projectMemberIds = async function(userId) {
    const ids = await readableProjectIds(userId);
    if (ids === null || !userId) {
        return ids;
    }
    const members = new Set([userId]);
    (await Projects.find({ '_id': { $in: ids } }, {
        fields: { 'createdByID': 1 }
    }).fetchAsync()).forEach(p => p.createdByID && members.add(p.createdByID));
    (await InvitedUsersToProjects.find({ 'projectId': { $in: ids } }, {
        fields: { 'users': 1 }
    }).fetchAsync()).forEach(i => (i.users || []).forEach(u => u.userId && members.add(u.userId)));
    return Array.from(members);
};

// Throws unless the user can edit the project.
export const requireProjectEditor = async function(userId, projectId) {
    requireLoggedIn(userId);
    if (!await canEditProject(userId, projectId)) {
        throw notAuthorized('You cannot edit this project.');
    }
};

// Throws unless the user is the project's owner or an admin.
export const requireProjectOwnerOrAdmin = async function(userId, projectId) {
    requireLoggedIn(userId);
    if (typeof projectId === 'string' && (await isAdmin(userId) || await projectOwner(projectId) === userId)) {
        return;
    }
    throw notAuthorized('Only the owner of this project or an admin can do this.');
};
