// The projects of the user, their people and their dates: for the pages of the
// platform (the projects, the profile, Admin). They need the subscriptions
// 'projects' and 'invitedUsersToProjects'.
import { Meteor } from 'meteor/meteor';
import { i18n } from 'meteor/universe:i18n';
import moment from 'moment';
import { Projects } from '/lib/collections/projects.js';
import { InvitedUsersToProjects } from '/lib/collections/invited_users_to_projects.js';
import { userColor } from './presence.js';
import { getLanguage } from './i18n.js';
import { initialOf } from '/imports/platform/look/header.js';

export const isMine = project => project.createdByID === Meteor.userId();
const invitedTo = projectId => (InvitedUsersToProjects.findOne({ projectId: projectId }) || {}).users || [];

// Theirs and those they are invited to, the last changed first. (An admin can
// read every project: the others are on the Admin page.)
export const myProjects = function() {
    const shared = InvitedUsersToProjects.find({ 'users.userId': Meteor.userId() }).map(invited => invited.projectId);
    return Projects.find({ $or: [{ createdByID: Meteor.userId() }, { _id: { $in: shared } }] }, { sort: { lastUpdatedAt: -1 } }).fetch();
};

// The owner, then the people invited
export const peopleOf = project => [{ userId: project.createdByID, username: project.createdBy }].concat(invitedTo(project._id))
    .map(user => ({ username: user.username, color: userColor(user.userId), initial: initialOf(user.username) }));

// "Today", "Yesterday", "19 December", "19 December 2025"
export const dayOf = function(date) {
    getLanguage();
    const day = moment(date);
    if (day.isSame(moment(), 'day')) return i18n.__('projects_today');
    if (day.isSame(moment().subtract(1, 'day'), 'day')) return i18n.__('projects_yesterday');
    return day.format(day.isSame(moment(), 'year') ? 'D MMMM' : 'D MMMM YYYY');
};
