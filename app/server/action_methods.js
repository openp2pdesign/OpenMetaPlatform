// The export of a project's actions (server/lib/actions.js), as JSON, for the
// project's owner and admins:
//   Meteor.call('exportProjectActions', projectId)                      codes in place of the people
//   Meteor.call('exportProjectActions', projectId, { people: 'full' })  their ids and usernames
import { check, Match } from 'meteor/check';
import { requireProjectOwnerOrAdmin } from './lib/permissions.js';
import { projectActions } from './lib/actions.js';

Meteor.methods({
    'exportProjectActions': async function(projectId, options) {
        await requireProjectOwnerOrAdmin(this.userId, projectId);
        check(projectId, String);
        check(options, Match.Maybe({ people: Match.Optional(Match.OneOf('codes', 'full')) }));
        return projectActions(projectId, (options && options.people) || 'codes');
    }
});
