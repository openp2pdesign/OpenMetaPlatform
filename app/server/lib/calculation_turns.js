// Who can ask the analysis service, and when. It does one calculation at a
// time, for everybody: so
// - each person has one calculation at a time. Their next one waits here, not
//   in the service, and the others wait for one of theirs at most;
// - the same calculation, asked twice at the same moment, is made once.
// (In the memory of this process: the app runs as one.)
import { noNetwork } from './analysis_service.js';

const MAX_WAIT_MS = 60 * 1000;

// userId -> resolves when their calculations up to now are over
const lastOf = new Map();

// Runs work when the person's calculations before it are over
export const inTurn = async function(userId, work) {
    const before = lastOf.get(userId) || Promise.resolve();
    let leave, timer;
    const over = new Promise(function(resolve) { leave = resolve; });
    const last = before.then(() => over);
    lastOf.set(userId, last);
    last.then(() => lastOf.get(userId) === last && lastOf.delete(userId));
    try {
        await Promise.race([before, new Promise(function(resolve, reject) {
            timer = Meteor.setTimeout(() => reject(noNetwork('too-long')), MAX_WAIT_MS);
        })]);
        return await work();
    } finally {
        Meteor.clearTimeout(timer);
        leave();
    }
};

// key -> the promise of a calculation that is not over
const running = new Map();

// Runs work, or waits for the same one if it is already running
export const once = function(key, work) {
    if (!running.has(key)) running.set(key, work().finally(() => running.delete(key)));
    return running.get(key);
};
