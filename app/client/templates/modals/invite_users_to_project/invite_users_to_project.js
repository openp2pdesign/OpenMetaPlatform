// Who is invited to a project: the owner or an admin changes the list, and
// Save sends it whole (updateInvitedUsersToProject). The names suggested are
// the people who share a project with the user (usersList); anyone else is
// invited by their username, which the server checks.
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { InvitedUsersToProjects } from '../../../../lib/collections/invited_users_to_projects.js';
import { windowDoes } from '../../../lib/window.js';

// The name in the field goes to the list
const add = function(instance) {
    const input = instance.find('#new-user-invited');
    const username = input.value.trim().replace(/^@/, '');
    if (username && !instance.people.get().includes(username)) instance.people.set(instance.people.get().concat(username));
    input.value = '';
};

windowDoes('InviteUsersToProject', function(instance, project) {
    // Before the list has arrived, saving would remove everyone
    if (!instance.people.get()) return Promise.reject(new Error('not-ready'));
    add(instance);
    return Meteor.callAsync('updateInvitedUsersToProject', project._id, instance.people.get());
});

Template.InviteUsersToProject.onCreated(function() {
    this.people = new ReactiveVar(null);
    const invited = this.subscribe('invitedUsersToProjects');
    this.subscribe('usersList');
    this.autorun(computation => {
        if (!invited.ready()) return;
        // Once: then the list is the one being edited
        computation.stop();
        const { users = [] } = InvitedUsersToProjects.findOne({ projectId: this.data._id }) || {};
        this.people.set(users.map(user => user.username));
    });
});

Template.InviteUsersToProject.helpers({
    people: () => Template.instance().people.get(),
    ready: () => !!Template.instance().people.get(),
    notReady: () => Template.instance().people.get() ? null : 'disabled',
    known: function() {
        const people = Template.instance().people.get() || [];
        return Meteor.users.find({}, { sort: { username: 1 } }).map(user => user.username)
            .filter(username => username && username !== this.createdBy && !people.includes(username));
    }
});

Template.InviteUsersToProject.events({
    'click #add-user': function(event, instance) {
        if (!instance.people.get()) return;
        add(instance);
        instance.find('#new-user-invited').focus();
    },
    'keydown #new-user-invited': function(event, instance) {
        // Enter adds the name; with an empty field, it saves
        if (event.key !== 'Enter' || !event.currentTarget.value.trim() || !instance.people.get()) return;
        event.preventDefault();
        add(instance);
    },
    'click [data-remove]': function(event, instance) {
        const username = event.currentTarget.getAttribute('data-remove');
        instance.people.set(instance.people.get().filter(name => name !== username));
        instance.find('#new-user-invited').focus();
    }
});
