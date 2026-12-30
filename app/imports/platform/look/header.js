// The header's parts (header.html)
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { i18n } from 'meteor/universe:i18n';
import { currentProject } from '/client/lib/current_project.js';
import { userColor } from '/client/lib/presence.js';
// Here too: the pages import this file, some of them before index.js
import './header.html';

export const initialOf = username => (username || '?').charAt(0).toUpperCase();

const routeName = function() {
    const { route } = Router.current() || {};
    return route && route.getName();
};
// The pages of the site. inside: the page of a project is one of the projects
const PAGES = [
    { route: 'projectsList', name: 'look_projects', inside: 'projectsViz' },
    { route: 'AppHelp', name: 'help' },
    { route: 'admin', name: 'admin', adminOnly: true }
];
// The other pages, for the bar of a phone
const NAMES = { me: 'my_profile', TOSPage: 'terms_of_service', PrivacyPage: 'privacy_policy' };

Template.OmpHeaderHome.helpers({
    home: () => Meteor.userId() ? 'projectsList' : 'home'
});

Template.OmpHeaderSite.helpers({
    pages: () => PAGES.filter(page => !page.adminOnly || Roles.userIsInRole(Meteor.userId(), 'admin')),
    // aria-current: "page" for the page itself, "true" for what it is in
    current: function(page) {
        const now = routeName();
        return now === page.route ? 'page' : now && now === page.inside ? 'true' : null;
    },
    place: function() {
        const now = routeName();
        const project = now === 'projectsViz' && currentProject();
        if (project) return project.title;
        const page = PAGES.find(entry => entry.route === now);
        const name = page ? page.name : NAMES[now];
        return name ? i18n.__(name) : null;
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
