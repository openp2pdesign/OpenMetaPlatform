// The projects of the user, and those they are invited to, in one list: the
// last changed first.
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
import { productItems } from '../../../../lib/product.js';
import { overviewView, viewAddress } from '../../../../lib/project_views.js';
import { VIEW_GROUPS } from '../../../../lib/view_groups.js';
import { setNewProject } from '../../../lib/current_project.js';
import { openWindow } from '../../../lib/window.js';
import { isMine, myProjects, peopleOf, dayOf } from '../../../lib/my_projects.js';

const FILTERS = [
    { id: 'all', label: 'projects_all' },
    { id: 'mine', label: 'projects_mine' },
    { id: 'shared', label: 'projects_shared' }
];
// The people shown in a row; the others are a number
const PEOPLE = 3;

// The product's items in a project: of every kind, but not those that only
// hold others (OpenMetaDesign's processes hold the activities)
const holders = Object.values(productItems).map(item => item.parent).filter(Boolean);
const countItems = project => Object.values(productItems).filter(item => !holders.includes(item.kind)).reduce(function(sum, item) {
    const lists = item.chain.length === 1 ? [project[item.chain[0]]] : (project[item.chain[0]] || []).map(parent => parent[item.chain[1]]);
    return sum + lists.reduce((count, list) => count + (list || []).length, 0);
}, 0);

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
        return myProjects()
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
            function(projectId) {
                setNewProject(projectId);
                Router.go('projectsViz', { _id: projectId }, { query: 'view=' + viewAddress(overviewView) });
            },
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
        return Math.max(0, peopleOf(this.project).length - PEOPLE);
    },
    // Of everybody, also those who are only a number
    names: function() {
        return peopleOf(this.project).map(user => '@' + user.username).join(', ');
    },
    iso: function() {
        return this.project.lastUpdatedAt ? moment(this.project.lastUpdatedAt).toISOString() : '';
    },
    exact: function() {
        return moment(this.project.lastUpdatedAt).format('D MMMM YYYY, HH:mm');
    },
    day: function() {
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
Template.ProjectRow.events({
    'click .invite-project': function(event) {
        openWindow(event, 'InviteUsersToProject', this.project);
    },
    'click .delete-project': function(event) {
        openWindow(event, 'ConfirmProjectDelete', this.project);
    }
});
