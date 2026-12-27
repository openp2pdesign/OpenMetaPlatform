// The codes that stand for the people in an export with codes
// (server/lib/actions.js): P and 16 characters of an HMAC-SHA256 of the
// project's and the person's ids. The same person has always the same code in
// one project, and another one in another project. Without the secret nobody can
// calculate a code from an id, or find the id of a code by trying them all.
//
// The secret is made by the server the first time it is needed, and kept in a
// collection of its own, on the server only: never published, never returned,
// never logged. It is in the database's backup: if it is lost, every code
// changes.
import crypto from 'crypto';
import { Mongo } from 'meteor/mongo';

const ServerSecrets = new Mongo.Collection('serverSecrets');

ServerSecrets.deny({
    insert: () => true,
    update: () => true,
    remove: () => true
});

const SECRET_ID = 'actionCodes';

const actionCodesSecret = async function() {
    const stored = await ServerSecrets.findOneAsync({ _id: SECRET_ID });
    if (stored) return stored.secret;
    try {
        await ServerSecrets.insertAsync({ _id: SECRET_ID, secret: crypto.randomBytes(32).toString('hex') });
    } catch (error) {
        // Another export at the same moment made it first (the insert is
        // refused: the id exists); any other error shows just below
    }
    const made = await ServerSecrets.findOneAsync({ _id: SECRET_ID });
    if (!made) throw new Meteor.Error('no-secret', 'The codes could not be prepared.');
    return made.secret;
};

// A function id -> code for one project (null stays null)
export const personCodes = async function(projectId) {
    const secret = await actionCodesSecret();
    return id => id === null ? null : 'P' + crypto.createHmac('sha256', secret)
        .update(JSON.stringify([projectId, id])).digest('hex').slice(0, 16);
};
