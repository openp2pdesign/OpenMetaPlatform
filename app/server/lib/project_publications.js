// Publications of what belongs to projects, limited to the projects the user
// can read (server/lib/permissions.js: canReadProject), and kept in step with
// who can read them: a project the user is invited to appears, one they are
// removed from disappears (with everything published for it), and an admin
// who loses the role keeps only their own and invited projects.
//
// - watchReadableProjects(userId, { added, removed }): calls added(projectId)
//   and removed(projectId) as the set of projects the user can read changes.
// - publishProjectDocuments(sub, cursorsFor): publishes, for each project the
//   user can read, the cursors that cursorsFor(projectId) returns.
// - publishProjectMembers(sub, fields, selector, adminOptions): the users who
//   share a project with the user, and the user (an admin: every user), with
//   these fields; optionally only those matching selector.
// The client receives the same documents, with the same fields, as from a
// plain cursor: only which documents changes.
import { Projects } from '../../lib/collections/projects.js';
import { InvitedUsersToProjects } from '../../lib/collections/invited_users_to_projects.js';
import { isAdmin } from './permissions.js';

// Runs async functions one after the other (observe callbacks are not
// awaited); errors are logged, as Meteor does for observe callbacks.
const serial = function() {
    let last = Promise.resolve();
    return function(fn) {
        last = last.then(fn).catch(function(error) {
            Meteor._debug('Exception in a project publication:', error);
        });
        return last;
    };
};

// The documents of a publication, counted by the observers that send them: a
// document is added once and removed when no observer sends it any more (when
// access changes, the new observers start before the old ones stop, so a
// document that stays visible is never removed and added again).
const counted = function(sub) {
    const counts = new Map();
    const key = (collection, id) => collection + '\u0000' + id;
    return {
        added(collection, id, fields) {
            const n = counts.get(key(collection, id)) || 0;
            counts.set(key(collection, id), n + 1);
            if (n === 0) {
                sub.added(collection, id, fields);
            } else {
                sub.changed(collection, id, fields);
            }
        },
        changed(collection, id, fields) {
            sub.changed(collection, id, fields);
        },
        removed(collection, id) {
            const n = counts.get(key(collection, id)) || 0;
            if (n <= 1) {
                counts.delete(key(collection, id));
                sub.removed(collection, id);
            } else {
                counts.set(key(collection, id), n - 1);
            }
        }
    };
};

// Observes a cursor into a counted publication. Resolves to a function that
// stops the observer and withdraws its documents.
const observeInto = async function(cursor, docs) {
    const collection = cursor._getCollectionName();
    const ids = new Set();
    let stopped = false;
    const handle = await cursor.observeChangesAsync({
        added(id, fields) {
            if (stopped) return;
            ids.add(id);
            docs.added(collection, id, fields);
        },
        changed(id, fields) {
            if (stopped) return;
            docs.changed(collection, id, fields);
        },
        removed(id) {
            if (stopped) return;
            ids.delete(id);
            docs.removed(collection, id);
        }
    });
    return function() {
        stopped = true;
        handle.stop();
        ids.forEach(id => docs.removed(collection, id));
        ids.clear();
    };
};

// Calls onChange(isAdmin) now and whenever the user's admin role changes.
// Resolves to a stop function.
const watchAdmin = async function(userId, run, onChange) {
    let admin = await isAdmin(userId);
    await onChange(admin);
    let initializing = true;
    const recheck = function() {
        if (initializing) return;
        run(async function() {
            const now = await isAdmin(userId);
            if (now !== admin) {
                admin = now;
                await onChange(admin);
            }
        });
    };
    const handle = await Meteor.roleAssignment.find({
        'user._id': userId
    }).observeChangesAsync({
        added: recheck,
        changed: recheck,
        removed: recheck
    });
    initializing = false;
    return function() {
        handle.stop();
    };
};

// Calls callbacks.added(projectId) / callbacks.removed(projectId) (possibly
// async) as the projects the user can read change: every project for an
// admin, else the ones they own or are invited to. Resolves, after the
// initial added calls have finished, to a stop function.
export const watchReadableProjects = async function(userId, callbacks) {
    const run = serial();
    let stopped = false;
    // projectId -> how many sources give it (owned and invited: 2)
    const counts = new Map();
    const add = function(projectId) {
        const n = counts.get(projectId) || 0;
        counts.set(projectId, n + 1);
        if (n === 0) {
            run(() => !stopped && callbacks.added(projectId));
        }
    };
    const remove = function(projectId) {
        const n = counts.get(projectId) || 0;
        if (n <= 1) {
            counts.delete(projectId);
            run(() => !stopped && callbacks.removed(projectId));
        } else {
            counts.set(projectId, n - 1);
        }
    };
    // A source of project ids: an observer of a cursor, each document giving
    // one project id. Resolves to a function that stops it and withdraws them.
    const source = async function(cursor, projectIdOf) {
        const given = new Map();
        const handle = await cursor.observeChangesAsync({
            added(id, fields) {
                const projectId = projectIdOf(id, fields);
                given.set(id, projectId);
                add(projectId);
            },
            removed(id) {
                if (given.has(id)) {
                    remove(given.get(id));
                    given.delete(id);
                }
            }
        });
        return function() {
            handle.stop();
            given.forEach(projectId => remove(projectId));
            given.clear();
        };
    };
    // The sources of the current mode (admin or not)
    let stopSources = [];
    const stopAdmin = await watchAdmin(userId, run, async function(admin) {
        const old = stopSources;
        if (admin) {
            stopSources = [await source(Projects.find({}, {
                fields: { '_id': 1 }
            }), id => id)];
        } else {
            stopSources = [
                await source(Projects.find({
                    'createdByID': userId
                }, {
                    fields: { '_id': 1 }
                }), id => id),
                await source(InvitedUsersToProjects.find({
                    'users.userId': userId
                }, {
                    fields: { 'projectId': 1 }
                }), (id, fields) => fields.projectId)
            ];
        }
        old.forEach(stop => stop());
    });
    // The initial added calls
    await run(() => {});
    return function() {
        stopped = true;
        stopAdmin();
        stopSources.forEach(stop => stop());
    };
};

// Publishes, for each project the user can read, the cursors returned by
// cursorsFor(projectId) (each selecting that project's documents), and
// follows changes of access. Anonymous users get nothing.
// Use: Meteor.publish('x', function() {
//     return publishProjectDocuments(this, id => [X.find({ projectId: id })]);
// });
export const publishProjectDocuments = async function(sub, cursorsFor) {
    if (!sub.userId) {
        sub.ready();
        return;
    }
    const docs = counted(sub);
    // projectId -> the stop functions of its observers
    const observers = new Map();
    let stopped = false;
    const stopProject = function(projectId) {
        (observers.get(projectId) || []).forEach(stop => stop());
        observers.delete(projectId);
    };
    const stopWatching = await watchReadableProjects(sub.userId, {
        added: async function(projectId) {
            const stops = [];
            observers.set(projectId, stops);
            for (const cursor of cursorsFor(projectId)) {
                const stop = await observeInto(cursor, docs);
                if (stopped || observers.get(projectId) !== stops) {
                    stop();
                } else {
                    stops.push(stop);
                }
            }
        },
        removed: stopProject
    });
    sub.onStop(function() {
        stopped = true;
        stopWatching();
        Array.from(observers.keys()).forEach(stopProject);
    });
    sub.ready();
};

// Publishes the users who share a project with the user (its owner and
// invited users, of every project the user can read) and the user, with the
// given fields; an admin gets every user. Follows changes of access and of
// invitations. Anonymous users get nothing. selector (optional) narrows the
// users (e.g. a search); adminOptions (sort, limit) apply to an admin's
// single cursor (a member's are one per user).
export const publishProjectMembers = async function(sub, fields, selector = {}, adminOptions = {}) {
    const userId = sub.userId;
    if (!userId) {
        sub.ready();
        return;
    }
    const docs = counted(sub);
    const run = serial();
    let stopped = false;

    // Not an admin: one observer per member, counted by the projects that
    // bring them (and the user themselves, always)
    const memberMode = async function() {
        const counts = new Map();
        const userObservers = new Map();
        const addMember = function(memberId) {
            const n = counts.get(memberId) || 0;
            counts.set(memberId, n + 1);
            if (n === 0) {
                run(async function() {
                    if (stopped || !counts.has(memberId) || userObservers.has(memberId)) return;
                    userObservers.set(memberId, null);
                    const stop = await observeInto(Meteor.users.find(Object.assign({}, selector, {
                        '_id': memberId
                    }), {
                        fields: fields
                    }), docs);
                    if (stopped || !counts.has(memberId)) {
                        stop();
                        userObservers.delete(memberId);
                    } else {
                        userObservers.set(memberId, stop);
                    }
                });
            }
        };
        const removeMember = function(memberId) {
            const n = counts.get(memberId) || 0;
            if (n <= 1) {
                counts.delete(memberId);
                run(function() {
                    if (counts.has(memberId)) return;
                    const stop = userObservers.get(memberId);
                    userObservers.delete(memberId);
                    if (stop) stop();
                });
            } else {
                counts.set(memberId, n - 1);
            }
        };
        // The members of each readable project: projectId -> { owner, invited }
        const members = new Map();
        const setMembers = function(projectId, part, ids) {
            const entry = members.get(projectId);
            if (!entry) return;
            const before = entry[part];
            entry[part] = ids;
            ids.forEach(id => addMember(id));
            before.forEach(id => removeMember(id));
        };
        const projectObservers = new Map();
        addMember(userId);
        const stopWatching = await watchReadableProjects(userId, {
            added: async function(projectId) {
                members.set(projectId, { owner: [], invited: [] });
                const owner = await Projects.find({
                    '_id': projectId
                }, {
                    fields: { 'createdByID': 1 }
                }).observeChangesAsync({
                    added(id, f) {
                        setMembers(projectId, 'owner', f.createdByID ? [f.createdByID] : []);
                    },
                    removed() {
                        setMembers(projectId, 'owner', []);
                    }
                });
                const invitedIds = f => (f.users || []).map(u => u.userId).filter(Boolean);
                const invited = await InvitedUsersToProjects.find({
                    'projectId': projectId
                }, {
                    fields: { 'users': 1 }
                }).observeChangesAsync({
                    added(id, f) {
                        setMembers(projectId, 'invited', invitedIds(f));
                    },
                    changed(id, f) {
                        if ('users' in f) {
                            setMembers(projectId, 'invited', invitedIds(f));
                        }
                    },
                    removed() {
                        setMembers(projectId, 'invited', []);
                    }
                });
                projectObservers.set(projectId, [owner, invited]);
            },
            removed: function(projectId) {
                (projectObservers.get(projectId) || []).forEach(handle => handle.stop());
                projectObservers.delete(projectId);
                setMembers(projectId, 'owner', []);
                setMembers(projectId, 'invited', []);
                members.delete(projectId);
            }
        });
        await run(() => {});
        return function() {
            stopWatching();
            projectObservers.forEach(handles => handles.forEach(handle => handle.stop()));
            projectObservers.clear();
            members.clear();
            counts.clear();
            userObservers.forEach(stop => stop && stop());
            userObservers.clear();
        };
    };

    // An admin: every user
    const adminMode = function() {
        return observeInto(Meteor.users.find(selector, Object.assign({}, adminOptions, {
            fields: fields
        })), docs);
    };

    // (Its own queue: memberMode waits for run's queue to empty)
    let stopMode = function() {};
    const stopAdmin = await watchAdmin(userId, serial(), async function(admin) {
        const old = stopMode;
        stopMode = admin ? await adminMode() : await memberMode();
        old();
    });
    sub.onStop(function() {
        stopped = true;
        stopAdmin();
        stopMode();
    });
    sub.ready();
};
