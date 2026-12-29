// The admins' page. Who can do what is checked by the server's methods.
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { i18n } from 'meteor/universe:i18n';
import { Projects } from '../../../lib/collections/projects.js';
import { Settings } from '../../../lib/collections/settings.js';
import { InvitedUsersToProjects } from '../../../lib/collections/invited_users_to_projects.js';
import { settingsFields } from '../../../lib/product.js';
import { userColor } from '../../lib/presence.js';
import { dayOf, peopleOf } from '../../lib/my_projects.js';
import { openWindow } from '../../lib/window.js';
import { initialOf } from '/imports/platform/look/header.js';

const TABS = [
    { id: 'people', label: 'admin_people', template: 'AdminPeople' },
    { id: 'projects', label: 'projects', template: 'AdminProjects' },
    { id: 'settings', label: 'settings', template: 'AdminSettings' }
];
const openTab = function() {
    const { query = {} } = Router.current().params;
    return TABS.find(tab => tab.id === query.tab) || TABS[0];
};
Template.Admin.helpers({
    tabs: () => TABS.map(tab => ({
        label: tab.label,
        url: Router.path('admin', {}, { query: 'tab=' + tab.id }),
        current: tab === openTab() ? 'page' : null
    })),
    open: () => openTab().template
});

// ---------------- a list with a search. The rows in the page are PAGE, then
// PAGE more each time: there may be thousands of people.
const PAGE = 50;
const isAdmin = user => Roles.userIsInRole(user._id, 'admin');
const nameOf = ({ username, profile = {} }) => [profile.firstName, profile.lastName].filter(Boolean).join(' ') || username;
const count = (key, number) => i18n.__(number === 1 ? key + '_one' : key + '_many', { number: number });

const adminList = function(name, { subscriptions, all, words, none, helpers }) {
    Template[name].onCreated(function() {
        subscriptions.forEach(publication => this.subscribe(publication));
        this.search = new ReactiveVar('');
        this.limit = new ReactiveVar(PAGE);
        this.note = new ReactiveVar('');
        this.found = () => {
            if (!this.subscriptionsReady()) return [];
            const search = this.search.get().trim().toLowerCase();
            return all().filter(row => !search || words(row).toLowerCase().includes(search));
        };
    });
    Template[name].helpers(Object.assign({
        busy: () => String(!Template.instance().subscriptionsReady()),
        rows: () => Template.instance().found().slice(0, Template.instance().limit.get()),
        more: () => Template.instance().found().length > Template.instance().limit.get(),
        none: () => i18n.__(Template.instance().subscriptionsReady() ? none : 'loading'),
        note: () => Template.instance().note.get()
    }, helpers));
    Template[name].events({
        'input .omp-admin-search': function(event, instance) {
            instance.search.set(event.currentTarget.value);
            instance.limit.set(PAGE);
        },
        'click .omp-admin-more': (event, instance) => instance.limit.set(instance.limit.get() + PAGE)
    });
};

adminList('AdminPeople', {
    subscriptions: ['adminUsers', 'projects', 'invitedUsersToProjects'],
    all: () => Meteor.users.find({}, { sort: { username: 1 } }).fetch(),
    words: user => [nameOf(user), user.username, user.emails && user.emails[0] && user.emails[0].address].join(' '),
    none: 'admin_nobody',
    helpers: {
        color: user => userColor(user._id),
        initial: user => initialOf(user.username),
        fullName: nameOf,
        isAdmin: isAdmin,
        projectsOf: user => count('admin_projects', Projects.find({ createdByID: user._id }).count() + InvitedUsersToProjects.find({ 'users.userId': user._id }).count())
    }
});
const userOf = event => Meteor.users.findOne(event.currentTarget.closest('[data-user-id]').getAttribute('data-user-id'));
Template.AdminPeople.events({
    'click .edit-user': function(event, instance) {
        instance.note.set('');
        openWindow(event, 'UserProfileEdit', userOf(event));
    },
    'click .edit-admin': async function(event, instance) {
        const user = userOf(event);
        const admin = isAdmin(user);
        if (admin && Meteor.roleAssignment.find({ 'role._id': 'admin' }).count() === 1) {
            instance.note.set(i18n.__('admin_last'));
            return;
        }
        try {
            await Meteor.callAsync(admin ? 'deleteAdmin' : 'addAdmin', user._id);
            instance.note.set(i18n.__(admin ? 'admin_removed' : 'admin_made', { name: nameOf(user) }));
        } catch (error) {
            instance.note.set(i18n.__('account_error', { reason: error.reason || error.message }));
        }
    },
    'click .delete-user': function(event, instance) {
        const user = userOf(event);
        instance.note.set(isAdmin(user) ? i18n.__('admin_remove_first') : '');
        if (!isAdmin(user)) openWindow(event, 'ConfirmUserDelete', user);
    }
});

adminList('AdminProjects', {
    subscriptions: ['projects', 'invitedUsersToProjects'],
    all: () => Projects.find({}, { sort: { lastUpdatedAt: -1 } }).fetch(),
    words: project => [project.title, project.description, project.createdBy].join(' '),
    none: 'projects_not_found',
    helpers: {
        about: project => '@' + project.createdBy + ', ' + count('admin_persons', peopleOf(project).length),
        day: dayOf
    }
});
const projectOf = event => Projects.findOne(event.currentTarget.closest('[data-project-id]').getAttribute('data-project-id'));
Template.AdminProjects.events({
    'click .invite-project': event => openWindow(event, 'InviteUsersToProject', projectOf(event)),
    'click .delete-project': event => openWindow(event, 'ConfirmProjectDelete', projectOf(event))
});

// ---------------- the settings
Template.AdminSettings.onCreated(function() {
    // The public ones, and the secret ones, for the admins only
    this.subscribe('settings');
    this.subscribe('adminSettings');
    this.error = new ReactiveVar(null);
    this.note = new ReactiveVar('');
});
Template.AdminSettings.helpers({
    ready: () => Template.instance().subscriptionsReady(),
    error: () => Template.instance().error.get(),
    note: () => Template.instance().note.get(),
    settingsFields: function() {
        const stored = Settings.findOne() || {};
        return settingsFields.map(field => Object.assign({}, field, { textarea: field.type === 'textarea', value: stored[field.key] }));
    }
});
Template.AdminSettings.events({
    'input .platform-setting': (event, instance) => instance.note.set(''),
    'submit form': async function(event, instance) {
        event.preventDefault();
        const values = {};
        instance.findAll('.platform-setting').forEach(input => { values[input.getAttribute('data-key')] = input.value; });
        instance.error.set(null);
        instance.note.set('');
        try {
            await Meteor.callAsync('updateSettings', values);
            instance.note.set(i18n.__('shell_saved'));
        } catch (error) {
            instance.error.set(i18n.__('account_error', { reason: error.reason || error.message }));
        }
    }
});
