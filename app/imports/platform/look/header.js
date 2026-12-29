// The header's parts (header.html)
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { i18n } from 'meteor/universe:i18n';
import { userColor } from '/client/lib/presence.js';
// Here too: the pages import this file, some of them before index.js
import './header.html';

export const initialOf = username => (username || '?').charAt(0).toUpperCase();

Template.OmpHeaderHome.helpers({
    home: () => Meteor.userId() ? 'projectsList' : 'home',
    projects: () => !!Meteor.userId(),
    // On the page of the projects itself
    here: function() {
        const { route } = Router.current() || {};
        return !!route && route.getName() === 'projectsList';
    }
});

Template.OmpAccountMenu.helpers({
    color: () => userColor(Meteor.userId()),
    initial: function() {
        const user = Meteor.user();
        return initialOf(user && user.username);
    },
    title: function() {
        return this.user ? '@' + this.user.username + ' (' + i18n.__('presence_you') + ')' : null;
    }
});
