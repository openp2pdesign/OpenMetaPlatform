// Presence (platform 0.4): who has a project open and which fields they are
// editing, for the "X is editing this now" markers and the "who is here"
// list. A warning only: nothing here blocks an edit.
//
// - Publication projectPresence(projectId): for the project's readers only
//   (anyone else gets nothing, and nothing is recorded for them). Subscribing
//   records the user's presence on this connection; stopping the
//   subscription (the page closes) or closing the connection removes it.
// - Method presenceBeat(projectId, editing): the heartbeat (every
//   PRESENCE_BEAT_MS, and at once when the fields being edited change).
//   editing: [{ itemId, field }] (itemId null: a field of the project);
//   only an editor of the project can say they are editing.
// - A document whose last heartbeat is older than PRESENCE_EXPIRY_MS is
//   removed by a sweep every PRESENCE_SWEEP_MS (a browser that stopped
//   without closing its connection, a server that stopped: the TTL index
//   catches what nobody swept).
import { check, Match } from 'meteor/check';
import { Random } from 'meteor/random';
import { ProjectPresence, PRESENCE_EXPIRY_MS, PRESENCE_SWEEP_MS } from '../lib/collections/project_presence.js';
import { canEditProject, canReadProject, requireLoggedIn, requireProjectReader } from './lib/permissions.js';
import { publishProjectDocuments } from './lib/project_publications.js';

// What the client may say it is editing
const MAX_EDITING = 20;
const ShortString = Match.Where(value => typeof value === 'string' && value.length > 0 && value.length <= 100);
const EditingEntry = Match.Where(function(entry) {
    check(entry, {
        itemId: Match.OneOf(null, ShortString),
        field: ShortString
    });
    return true;
});
const Editing = Match.Where(function(editing) {
    check(editing, [EditingEntry]);
    return editing.length <= MAX_EDITING;
});

// The fields of a presence document that the readers receive
const publicFields = {
    projectId: 1,
    userId: 1,
    username: 1,
    connectionId: 1,
    editing: 1,
    seenAt: 1
};

// `generation` is ignored: the client changes it to subscribe again (a new
// presence) when its heartbeat finds its presence swept
Meteor.publish('projectPresence', async function(projectId, generation) {
    check(projectId, String);
    check(generation, Match.Optional(Number));
    if (!this.userId || !await canReadProject(this.userId, projectId)) {
        this.ready();
        return;
    }
    const user = await Meteor.users.findOneAsync(this.userId, { fields: { username: 1 } });
    const presenceId = Random.id();
    const connectionId = this.connection ? this.connection.id : null;
    await ProjectPresence.insertAsync({
        _id: presenceId,
        projectId: projectId,
        userId: this.userId,
        username: user ? user.username : '',
        connectionId: connectionId,
        editing: [],
        seenAt: new Date()
    });
    // The subscription stops when the page closes and when the connection
    // closes (Meteor stops every subscription of a closed connection)
    this.onStop(function() {
        ProjectPresence.removeAsync(presenceId).catch(function(error) {
            Meteor._debug('Exception removing a presence:', error);
        });
    });
    return publishProjectDocuments(this, id => id === projectId ? [ProjectPresence.find({
        projectId: projectId
    }, {
        fields: publicFields
    })] : []);
});

Meteor.methods({
    'presenceBeat': async function(projectId, editing) {
        check(projectId, String);
        check(editing, Editing);
        requireLoggedIn(this.userId);
        await requireProjectReader(this.userId, projectId);
        if (editing.length && !await canEditProject(this.userId, projectId)) {
            editing = [];
        }
        const connectionId = this.connection ? this.connection.id : null;
        // The presence of this connection on this project (none if the page
        // has not subscribed, or the heartbeat came after the sweep: the
        // client then subscribes again, see client/lib/presence.js)
        const updated = await ProjectPresence.updateAsync({
            projectId: projectId,
            userId: this.userId,
            connectionId: connectionId
        }, {
            $set: {
                editing: editing.map(entry => ({ itemId: entry.itemId, field: entry.field })),
                seenAt: new Date()
            }
        }, {
            multi: true
        });
        return updated > 0;
    }
});

// Removes the presences whose heartbeat stopped
const sweep = async function() {
    await ProjectPresence.removeAsync({
        seenAt: { $lt: new Date(Date.now() - PRESENCE_EXPIRY_MS) }
    });
};

Meteor.startup(async function() {
    // Safety net for documents nobody swept (a stopped server): MongoDB's
    // TTL monitor runs about once a minute
    await ProjectPresence.rawCollection().createIndex({ seenAt: 1 }, {
        expireAfterSeconds: Math.ceil(PRESENCE_EXPIRY_MS / 1000) * 4
    });
    await ProjectPresence.rawCollection().createIndex({ projectId: 1 });
    await sweep();
    Meteor.setInterval(function() {
        sweep().catch(error => Meteor._debug('Exception in the presence sweep:', error));
    }, PRESENCE_SWEEP_MS);
});
