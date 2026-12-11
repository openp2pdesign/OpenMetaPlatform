// The project's version history, in its own collection (ProjectVersions,
// lib/collections/project_versions.js; platform 0.4).
//
// recordVersion(userId, projectId, entry) adds one version: entry is either
// { diff } (editProject's deep-diff, a JSON string) or an operation
// ({ op, kind, itemId, fields, ... }, server/lib/items.js). Numbers come
// from the project's versionsCount, incremented atomically ($inc), so two
// changes at the same moment never get the same number; a unique index on
// (projectId, number) guards it.
//
// Coalescing: an update of ONE field of one item (or of the project) by the
// same user, within COALESCE_MS of their previous version, which was an
// update of the same field of the same item and is still the project's last
// version, replaces that version's `to` (its `from` stays the first one)
// instead of adding a new version. 20 quick saves of one field make one
// version; the edit statistics still count each save.
import { Random } from 'meteor/random';
import { Projects } from '../../lib/collections/projects.js';
import { ProjectVersions } from '../../lib/collections/project_versions.js';

// Repeated edits of the same field by one user within this time merge into
// one version
export const COALESCE_MS = 60 * 1000;

Meteor.startup(async function() {
    await ProjectVersions.createIndexAsync({ projectId: 1, number: 1 }, { unique: true });
});

// The driver's findOneAndUpdate returns the document (driver 6) or
// { value } (older drivers)
const resultDocument = result => (result && result.value !== undefined && result.lastErrorObject ? result.value : result);

// The next version number of the project (its versionsCount + 1, taken
// atomically). Throws not-found if the project is gone.
const nextNumber = async function(projectId) {
    const result = await Projects.rawCollection().findOneAndUpdate({
        '_id': projectId
    }, {
        $inc: { 'versionsCount': 1 }
    }, {
        returnDocument: 'after',
        projection: { 'versionsCount': 1 }
    });
    const project = resultDocument(result);
    if (!project) {
        throw new Meteor.Error('not-found', 'There is no such project.');
    }
    return project.versionsCount;
};

const singleField = entry => entry.op === 'update' && entry.fields && Object.keys(entry.fields).length === 1 ? Object.keys(entry.fields)[0] : null;

// Merges entry into the user's previous version if it can (see above).
// Returns the version's number, or null.
const coalesce = async function(userId, projectId, entry, now) {
    const field = singleField(entry);
    if (!field) return null;
    const last = await ProjectVersions.findOneAsync({ projectId: projectId }, { sort: { number: -1 } });
    if (!last || singleField(last) !== field || last.kind !== entry.kind || last.itemId !== entry.itemId ||
        last.updatedAtByID !== userId || now - last.updatedAt > COALESCE_MS) {
        return null;
    }
    const updated = await ProjectVersions.updateAsync({
        '_id': last._id,
        'updatedAtByID': userId,
        ['fields.' + field]: { $exists: true }
    }, {
        $set: {
            ['fields.' + field + '.to']: entry.fields[field].to,
            'updatedAt': now
        },
        $inc: { 'edits': 1 }
    });
    // (If someone else's version is numbered between the read above and this
    // update, a few milliseconds, the merge still holds only this user's
    // change of this field: the history stays right, only its order is off
    // by one version.)
    return updated ? last.number : null;
};

export const recordVersion = async function(userId, projectId, entry, options = {}) {
    const now = new Date();
    if (options.coalesce !== false) {
        const merged = await coalesce(userId, projectId, entry, now);
        if (merged !== null) {
            return { number: merged, coalesced: true };
        }
    }
    const user = await Meteor.users.findOneAsync({ '_id': userId }, { fields: { 'username': 1 } });
    const number = await nextNumber(projectId);
    await ProjectVersions.insertAsync(Object.assign({}, entry, {
        'projectId': projectId,
        'number': number,
        'id': Random.id(),
        'edits': 1,
        'updatedAt': now,
        'updatedAtBy': user ? user.username : '',
        'updatedAtByID': userId
    }));
    return { number: number, coalesced: false };
};

// The project's versions, oldest first (for tests and the server)
export const projectVersions = function(projectId) {
    return ProjectVersions.find({ projectId: projectId }, { sort: { number: 1 } }).fetchAsync();
};

// Removes a project's versions (deleteProject)
export const removeProjectVersions = function(projectId) {
    return ProjectVersions.removeAsync({ projectId: projectId });
};
