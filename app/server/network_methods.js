// The network of the people of a project, calculated by the analysis service
// (docs/platform/NETWORKS.md):
//   Meteor.call('projectNetwork', projectId, options)  the network and its measures
//   Meteor.call('similarToMe', projectId, options)     who is similar to the caller
// For everybody who can read the project. The service receives codes in place
// of the people, and the list of actions never goes to the browser.
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import { requireProjectReader } from './lib/permissions.js';
import { projectActionsWithCodes } from './lib/actions.js';
import { askAnalysisService } from './lib/analysis_service.js';
import { inTurn, once } from './lib/calculation_turns.js';
import { readNetworkOptions, readSimilarOptions } from './lib/network_options.js';
import { readNetworkAnswer, readSimilarAnswer } from './lib/network_answers.js';
import { hashOfActions, findNetworkResult, keepNetworkResult } from './lib/network_results.js';

// The network from a kept result: { actions, calculatedAt, network }, or null
const fromKept = async function(projectId, asked, people, actions) {
    const kept = await findNetworkResult(projectId, asked, actions);
    if (!kept) return null;
    try {
        return { actions: kept.actions, calculatedAt: kept.calculatedAt, network: readNetworkAnswer(kept.answer, asked, people) };
    } catch (error) {
        // It has the code of someone who is not in the project's list any more
        return null;
    }
};

const calculate = async function(projectId, asked, list, people, actions) {
    const { answer, network } = await askAnalysisService('network', Object.assign({ actions: list }, asked),
        received => ({ answer: received, network: readNetworkAnswer(received, asked, people) }));
    const calculatedAt = new Date();
    await keepNetworkResult(projectId, asked, { actions: actions, calculatedAt: calculatedAt, answer: answer });
    return { actions: actions, calculatedAt: calculatedAt, network: network };
};

// The people of the nodes, with the usernames of now: null for a deleted account
const peopleOf = async function(nodes) {
    const users = await Meteor.users.find({ _id: { $in: nodes.map(node => node.id) } }, { fields: { username: 1 } }).fetchAsync();
    const usernames = new Map(users.map(user => [user._id, user.username]));
    return nodes.map(({ id }) => ({ id: id, username: usernames.get(id) || null }));
};

Meteor.methods({
    'projectNetwork': async function(projectId, options) {
        // The person's other methods don't wait for this one
        this.unblock();
        await requireProjectReader(this.userId, projectId);
        const { edges: withEdges, asked } = readNetworkOptions(options);
        const { list, people } = await projectActionsWithCodes(projectId);
        const actions = hashOfActions(list);
        const good = () => fromKept(projectId, asked, people, actions);
        let result = await good();
        let old = false;
        if (!result) {
            try {
                // (Looked for again: it can be there after waiting for the turn)
                result = await inTurn(this.userId, () => once(JSON.stringify([projectId, actions, asked]),
                    async () => await good() || calculate(projectId, asked, list, people, actions)));
            } catch (error) {
                if (error.error !== 'no-network') throw error;
                result = await fromKept(projectId, asked, people);
                if (!result) throw error;
                old = result.actions !== actions;
            }
            // It can take a minute: the person could have lost the project
            await requireProjectReader(this.userId, projectId);
        }
        const { nodes, edges, measures, made_with, cite } = result.network;
        return Object.assign({ people: await peopleOf(nodes), nodes: nodes }, withEdges ? { edges: edges } : {}, {
            measures: measures,
            // Which list of actions it comes from: the edges change only with it
            actionsSign: result.actions.slice(0, 16),
            calculatedAt: result.calculatedAt.toISOString(),
            old: old,
            made_with: made_with,
            cite: cite
        });
    },
    'similarToMe': async function(projectId, options) {
        this.unblock();
        const nobody = { people: {} };
        if (!this.userId) return nobody;
        await requireProjectReader(this.userId, projectId);
        const asked = readSimilarOptions(options);
        const { list, people, codeOf } = await projectActionsWithCodes(projectId);
        const me = codeOf(this.userId);
        // Someone who is in no action: the service would refuse the request
        if (!list.actions.some(({ actor, object, mentions }) => actor.id === me || object.id === me || mentions.includes(me))) return nobody;
        const similar = await inTurn(this.userId, () => askAnalysisService('similar', Object.assign({ actions: list, person: me }, asked),
            received => readSimilarAnswer(received, people)));
        await requireProjectReader(this.userId, projectId);
        return Object.keys(similar.people).length ? similar : nobody;
    }
});

// For each person and method. After that, Meteor's error: too-many-requests
const CALLS_A_MINUTE = 30;
DDPRateLimiter.addRule({
    type: 'method',
    name: name => ['projectNetwork', 'similarToMe'].includes(name),
    userId: () => true
}, CALLS_A_MINUTE, 60 * 1000);
