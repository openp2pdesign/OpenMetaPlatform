// The user's profile: who they are, their last projects and discussions, their
// account. Everything is changed in the page, with the platform's methods
// (updateUserFirstName...) and Meteor's own for the password.
import { Meteor } from 'meteor/meteor';
import { Accounts } from 'meteor/accounts-base';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { Tracker } from 'meteor/tracker';
import { i18n } from 'meteor/universe:i18n';
import moment from 'moment';
import { Discussions } from '../../../lib/collections/discussions.js';
import { passwordMinLength } from '../../../lib/accounts.js';
import { userColor } from '../../lib/presence.js';
import { myProjects, peopleOf, dayOf } from '../../lib/my_projects.js';
import { initialOf } from '/imports/platform/look/header.js';

// The last ones
const PROJECTS = 5;
const DISCUSSIONS = 5;

// The messages are saved with < > & " ' written as HTML (simple-chat)
const asText = html => new DOMParser().parseFromString(String(html), 'text/html').body.textContent;
const timeOf = date => moment(date).isSame(moment(), 'day') ? moment(date).format('HH:mm') : dayOf(date);
const nameOf = user => [user.profile && user.profile.firstName, user.profile && user.profile.lastName].filter(Boolean).join(' ') || user.username;

Template.Me.onCreated(function() {
    ['projects', 'invitedUsersToProjects', 'discussions'].forEach(name => this.subscribe(name));
    this.look = new ReactiveVar('me');
    this.editing = new ReactiveVar(false);
    this.changing = new ReactiveVar(null);   // 'email' or 'password'
    this.note = new ReactiveVar('');
    // A form closes: what opened it has the focus again
    this.close = (note, opener) => {
        this.editing.set(false);
        this.changing.set(null);
        this.note.set(note || '');
        Tracker.afterFlush(() => {
            const button = this.view.isDestroyed ? null : this.find(opener);
            if (button) button.focus();
        });
    };
});

const look = () => Template.instance().look.get();
Template.Me.helpers({
    user: () => Meteor.user(),
    mine: () => look() === 'me',
    others: () => String(look() === 'others'),
    heading: function() {
        return look() === 'me' ? i18n.__('profile_title') : i18n.__('profile_of', { name: nameOf(Meteor.user()) });
    },
    editing: () => Template.instance().editing.get(),
    changing: kind => Template.instance().changing.get() === kind,
    open: kind => String(Template.instance().changing.get() === kind),
    close: () => Template.instance().close,
    note: () => Template.instance().note.get(),
    ready: () => Template.instance().subscriptionsReady(),
    fullName: () => nameOf(Meteor.user()),
    color: () => userColor(Meteor.userId()),
    initial: () => initialOf(Meteor.user().username),
    projects: function() {
        if (!Template.instance().subscriptionsReady()) return [];
        const projects = myProjects();
        // The others see the projects that they share with the user
        return (look() === 'me' ? projects : projects.filter(project => peopleOf(project).length > 1)).slice(0, PROJECTS);
    },
    day: dayOf,
    // Those where the user wrote, the last message first
    discussions: function() {
        if (!Template.instance().subscriptionsReady()) return [];
        const projects = new Map(myProjects().map(project => [project._id, project]));
        return Discussions.find({ 'comments.createdByID': Meteor.userId() }).fetch()
            .filter(discussion => projects.has(discussion.projectId))
            .map(discussion => ({ discussion: discussion, last: discussion.comments[discussion.comments.length - 1] }))
            .sort((a, b) => b.last.createdAt - a.last.createdAt)
            .slice(0, DISCUSSIONS)
            .map(function({ discussion, last }) {
                const project = projects.get(discussion.projectId);
                return {
                    project: project,
                    about: discussion.attachedToDescription,
                    last: last.createdBy + ': ' + asText(last.body),
                    where: project.title + ', ' + timeOf(last.createdAt)
                };
            });
    }
});

Template.Me.events({
    'click [data-look]': function(event, instance) {
        instance.look.set(event.currentTarget.getAttribute('data-look'));
        instance.editing.set(false);
        instance.changing.set(null);
        instance.note.set('');
    },
    'click #edit-profile': function(event, instance) {
        instance.note.set('');
        instance.editing.set(true);
    },
    'click #cancel': (event, instance) => instance.close('', '#edit-profile'),
    'saved #profile-form': (event, instance) => instance.close(i18n.__('shell_saved'), '#edit-profile'),
    'click [data-change]': function(event, instance) {
        const kind = event.currentTarget.getAttribute('data-change');
        instance.note.set('');
        instance.changing.set(instance.changing.get() === kind ? null : kind);
    }
});

// ---------------- the name and the bio
Template.ProfileForm.onCreated(function() {
    this.invalid = new ReactiveVar(null);
    this.error = new ReactiveVar(null);
});
Template.ProfileForm.onRendered(function() {
    this.find('#new-firstname').focus();
});
Template.ProfileForm.helpers({
    invalid: () => Template.instance().invalid.get(),
    error: () => Template.instance().error.get()
});
Template.ProfileForm.events({
    'input #new-firstname': (event, instance) => instance.invalid.set(null),
    'submit form': async function(event, instance) {
        event.preventDefault();
        const form = event.currentTarget;
        const { _id, profile = {} } = this.user;
        const value = selector => instance.find(selector).value.trim();
        const values = [
            ['updateUserFirstName', value('#new-firstname'), profile.firstName],
            ['updateUserLastName', value('#new-lastname'), profile.lastName],
            ['updateUserBio', value('#new-bio'), profile.bio]
        ];
        if (!values[0][1]) {
            instance.invalid.set('true');
            instance.find('#new-firstname').focus();
            return;
        }
        try {
            for (const [method, now, before] of values) {
                if (now !== (before || '')) await Meteor.callAsync(method, _id, now);
            }
            $(form).trigger('saved');
        } catch (error) {
            instance.error.set(i18n.__('account_error', { reason: error.reason || error.message }));
        }
    }
});

// ---------------- the e-mail and the password
Template.AccountForm.onCreated(function() {
    this.error = new ReactiveVar(null);
    this.done = note => this.data.close(note, '[data-change="' + this.data.kind + '"]');
});
Template.AccountForm.onRendered(function() {
    this.find('input:not([hidden])').focus();
});
Template.AccountForm.helpers({
    isEmail: function() {
        return this.kind === 'email';
    },
    error: () => Template.instance().error.get(),
    passwordHelp: () => i18n.__('account_help_password', { number: passwordMinLength })
});
const SAVE = {
    email: async function(instance, user) {
        const email = instance.find('#new-email').value.trim();
        if (!validateEmail(email)) throw new Error(i18n.__('account_write_email'));
        if (email !== user.emails[0].address) await Meteor.callAsync('updateUserEmail', user._id, email);
        return i18n.__('profile_email_changed');
    },
    password: async function(instance) {
        const before = instance.find('#current-password').value;
        const now = instance.find('#new-password').value;
        if (!before) throw new Error(i18n.__('profile_write_current_password'));
        if (now.length < passwordMinLength) throw new Error(i18n.__('account_short_password', { number: passwordMinLength }));
        await new Promise((resolve, reject) => Accounts.changePassword(before, now, function(error) {
            if (!error) resolve();
            else reject(error.error === 403 ? new Error(i18n.__('profile_wrong_password')) : error);
        }));
        return i18n.__('profile_password_changed');
    }
};
Template.AccountForm.events({
    'click [data-cancel]': (event, instance) => instance.done(''),
    'submit form': function(event, instance) {
        event.preventDefault();
        instance.error.set(null);
        SAVE[this.kind](instance, this.user).then(instance.done, error => instance.error.set(error.reason || error.message));
    }
});
