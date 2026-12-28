// The networks already calculated, one document for each project and options:
//   { projectId, options, actions, calculatedAt, usedAt, madeWith, answer }
// - options: as JSON, always written in the same way (network_options.js);
// - actions: the hash of the list of actions it was calculated from. While the
//   list is the same, the result is good. After that, it is only for when the
//   service does not answer;
// - answer: the service's answer with its codes, as compressed JSON. It has no
//   id and no username of a person.
// On the server only: never published, no client writes.
import crypto from 'crypto';
import { promisify } from 'util';
import { gzip, gunzip } from 'zlib';
import { Mongo } from 'meteor/mongo';
import { Projects } from '../../lib/collections/projects.js';

const NetworkResults = new Mongo.Collection('networkResults');

NetworkResults.deny({
    insert: () => true,
    update: () => true,
    remove: () => true
});

Meteor.startup(async function() {
    await NetworkResults.createIndexAsync({ projectId: 1, options: 1 }, { unique: true });
});

// How many are kept for each project, the last ones used
const KEPT = 10;
// A MongoDB document can have 16 MB: this leaves space for the rest of it
const MAX_BYTES = 15 * 1024 * 1024;

const zip = promisify(gzip);
const unzip = promisify(gunzip);

// The hash of a list of actions, without the moment when the list was made
export const hashOfActions = function(list) {
    return crypto.createHash('sha256').update(JSON.stringify(Object.assign({}, list, { generatedAt: null }))).digest('hex');
};

// The kept result for these options, or null: { actions, calculatedAt,
// answer }. With an actions hash, only if it was calculated from that list.
export const findNetworkResult = async function(projectId, asked, actions) {
    const selector = { projectId: projectId, options: JSON.stringify(asked) };
    if (actions) selector.actions = actions;
    const kept = await NetworkResults.findOneAsync(selector);
    if (!kept) return null;
    await NetworkResults.updateAsync({ _id: kept._id }, { $set: { usedAt: new Date() } });
    return {
        actions: kept.actions,
        calculatedAt: kept.calculatedAt,
        answer: JSON.parse(await unzip(kept.answer))
    };
};

const save = async function(projectId, asked, { actions, calculatedAt, answer }) {
    const zipped = await zip(JSON.stringify(answer));
    if (zipped.length > MAX_BYTES) return;
    const madeWith = JSON.stringify(answer.made_with);
    await NetworkResults.upsertAsync({ projectId: projectId, options: JSON.stringify(asked) }, {
        $set: { actions: actions, calculatedAt: calculatedAt, usedAt: new Date(), madeWith: madeWith, answer: zipped }
    });
    // One project never has results of two versions of the service
    await NetworkResults.removeAsync({ projectId: projectId, madeWith: { $ne: madeWith } });
    const old = await NetworkResults.find({ projectId: projectId }, { sort: { usedAt: -1 }, skip: KEPT, fields: { _id: 1 } }).fetchAsync();
    if (old.length) await NetworkResults.removeAsync({ _id: { $in: old.map(result => result._id) } });
    // The project could have been deleted during the calculation
    if (!await Projects.findOneAsync({ _id: projectId }, { fields: { _id: 1 } })) await removeNetworkResults(projectId);
};

// Keeps a result, if it can: the answer never depends on it
export const keepNetworkResult = async function(projectId, asked, result) {
    try {
        await save(projectId, asked, result);
    } catch (error) {
        console.log('A network could not be kept.');
    }
};

// Removes a project's results (deleteProject)
export const removeNetworkResults = function(projectId) {
    return NetworkResults.removeAsync({ projectId: projectId });
};
