// Who has a project open, and which fields they are editing (platform 0.4,
// docs/platform/REALTIME.md, section 10): a warning only, never a lock.
//
// One document per browser connection and project page:
//   { projectId, userId, username, connectionId,
//     editing: [{ itemId, field }],   itemId null: a field of the project itself
//     seenAt }                        the last heartbeat
// Written by the server only (server/presence.js): added when the page
// subscribes to projectPresence, kept alive by the presenceBeat method,
// removed when the page closes, the connection closes, or the heartbeat is
// older than PRESENCE_EXPIRY_MS. Read only by the project's readers.
import { Mongo } from 'meteor/mongo';

export const ProjectPresence = new Mongo.Collection('projectPresence');

// The client sends a heartbeat every PRESENCE_BEAT_MS; a document whose last
// heartbeat is older than PRESENCE_EXPIRY_MS is removed (the server sweeps
// every PRESENCE_SWEEP_MS, and a TTL index catches what a stopped server
// left behind).
export const PRESENCE_BEAT_MS = 10 * 1000;
export const PRESENCE_EXPIRY_MS = 30 * 1000;
export const PRESENCE_SWEEP_MS = 5 * 1000;
// A form keeps reporting the field the user left for PRESENCE_LINGER_MS
// (a click elsewhere, another tab or window), unless the user went to
// another field, closed the form or the page (client/lib/form_session.js;
// the author, 12 December 2026)
export const PRESENCE_LINGER_MS = 10 * 1000;

if (Meteor.isServer) {
    ProjectPresence.deny({
        insert: () => true,
        update: () => true,
        remove: () => true
    });
}
