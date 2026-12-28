// The projects of the user, and those they are invited to, in one list: the
// last changed first. (An admin can read every project: the others are on the
// Admin page.)
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { i18n } from 'meteor/universe:i18n';
import moment from 'moment';
import 'pnotify/dist/pnotify.css';
import PNotify from 'pnotify';
// DataTables' Bootstrap CSS (DataTables itself: client/lib/data_table), for
// the pages that still have tables
import 'datatables.net-bs5/css/dataTables.bootstrap5.css';
import { Projects } from '../../../../lib/collections/projects.js';
import { InvitedUsersToProjects } from '../../../../lib/collections/invited_users_to_projects.js';
import { productItems } from '../../../../lib/product.js';
import { VIEW_GROUPS } from '../../../../lib/view_groups.js';
import { getLanguage } from '../../../lib/i18n.js';
import { userColor } from '../../../lib/presence.js';
import { initialOf } from '/imports/platform/look/header.js';

const FILTERS = [
    { id: 'all', label: 'projects_all' },
    { id: 'mine', label: 'projects_mine' },
    { id: 'shared', label: 'projects_shared' }
];
// The people shown in a row; the others are a number
const PEOPLE = 3;

const isMine = project => project.createdByID === Meteor.userId();
const invitedTo = projectId => (InvitedUsersToProjects.findOne({ projectId: projectId }) || {}).users || [];

// The product's items in a project: of every kind, but not those that only
// hold others (OpenMetaDesign's processes hold the activities)
const holders = Object.values(productItems).map(item => item.parent).filter(Boolean);
const countItems = project => Object.values(productItems).filter(item => !holders.includes(item.kind)).reduce(function(sum, item) {
    const lists = item.chain.length === 1 ? [project[item.chain[0]]] : (project[item.chain[0]] || []).map(parent => parent[item.chain[1]]);
    return sum + lists.reduce((count, list) => count + (list || []).length, 0);
}, 0);

// "Today", "Yesterday", "19 December", "19 December 2025"
const dayOf = function(date) {
    const day = moment(date);
    if (day.isSame(moment(), 'day')) return i18n.__('projects_today');
    if (day.isSame(moment().subtract(1, 'day'), 'day')) return i18n.__('projects_yesterday');
    return day.format(day.isSame(moment(), 'year') ? 'D MMMM' : 'D MMMM YYYY');
};

Template.ProjectsList.onCreated(function() {
    this.filter = new ReactiveVar('all');
    this.search = new ReactiveVar('');
    ['projects', 'invitedUsersToProjects'].forEach(name => this.subscribe(name));
});

Template.ProjectsList.helpers({
    filters: () => FILTERS,
    pressed: id => String(Template.instance().filter.get() === id),
    busy: () => String(!Template.instance().subscriptionsReady()),
    projects: function() {
        const instance = Template.instance();
        // Not a part of the list: all at once
        if (!instance.subscriptionsReady()) return [];
        const filter = instance.filter.get();
        const words = instance.search.get().trim().toLowerCase();
        const shared = InvitedUsersToProjects.find({ 'users.userId': Meteor.userId() }).map(invited => invited.projectId);
        return Projects.find({ $or: [{ createdByID: Meteor.userId() }, { _id: { $in: shared } }] }, { sort: { lastUpdatedAt: -1 } }).fetch()
            .filter(project => filter === 'all' || (filter === 'mine') === isMine(project))
            .filter(project => !words || (project.title + ' ' + project.description).toLowerCase().includes(words));
    },
    none: function() {
        const instance = Template.instance();
        if (!instance.subscriptionsReady()) return 'projects_loading';
        return instance.search.get().trim() || instance.filter.get() !== 'all' ? 'projects_not_found' : 'projects_none';
    }
});

const notifyError = function(text) {
    const notice = new PNotify({
        type: 'error',
        text: text,
        icon: false,
        addclass: 'pnotify stack-topright',
        buttons: { closer: true, sticker: false }
    });
    notice.get().click(() => notice.remove());
};

Template.ProjectsList.events({
    'input .omp-projects-search': (event, instance) => instance.search.set(event.currentTarget.value),
    'click [data-filter]': (event, instance) => instance.filter.set(event.currentTarget.getAttribute('data-filter')),
    'click #create-project-button': function() {
        Meteor.callAsync('createProject').then(
            projectId => Router.go('projectsViz', { _id: projectId }),
            () => notifyError(i18n.__('projects_create_error')));
    }
});

Template.ProjectRow.helpers({
    counts: function() {
        const [design] = VIEW_GROUPS;
        const number = countItems(this.project);
        return [{
            class: 'omp-group-' + design.id,
            icon: design.icon,
            number: number,
            text: i18n.__(number === 1 ? 'projects_item' : 'projects_items', { name: i18n.__(design.name), number: number })
        }];
    },
    people: function() {
        return peopleOf(this.project).slice(0, PEOPLE);
    },
    morePeople: function() {
        const more = peopleOf(this.project).slice(PEOPLE);
        return more.length ? { number: more.length, names: more.map(user => '@' + user.username).join(', ') } : null;
    },
    iso: function() {
        return this.project.lastUpdatedAt ? moment(this.project.lastUpdatedAt).toISOString() : '';
    },
    exact: function() {
        return moment(this.project.lastUpdatedAt).format('DD-MM-YYYY HH:mm');
    },
    day: function() {
        getLanguage();
        return dayOf(this.project.lastUpdatedAt);
    },
    by: function() {
        return i18n.__(isMine(this.project) ? 'projects_by' : 'projects_by_shared', { name: this.project.lastUpdatedBy });
    },
    menuLabel: function() {
        return i18n.__('projects_more', { name: this.project.title });
    },
    // As the server says (server/lib/permissions.js): the owner or an admin
    canManage: function() {
        return isMine(this.project) || Roles.userIsInRole(Meteor.userId(), 'admin');
    }
});
// The owner, then the people invited
const peopleOf = project => [{ userId: project.createdByID, username: project.createdBy }].concat(invitedTo(project._id))
    .map(user => ({ username: user.username, color: userColor(user.userId), initial: initialOf(user.username) }));

Template.ProjectRow.events({
    'click .invite-project': function() {
        Modal.show('InviteUsersToProject', this.project);
    },
    'click .delete-project': function() {
        Modal.show('ConfirmProjectDelete', this.project);
    }
});
