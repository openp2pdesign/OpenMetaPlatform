// The shell's header: the brand, the project's title, who is here, the
// panel's button (a tablet's), the account menu
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { currentProject } from '/client/lib/current_project.js';
import { whoIsHere } from '/client/lib/presence.js';
import { i18n } from 'meteor/universe:i18n';
import { newMessages } from './chat.js';
import { panelOpen, openPanel, closePanel } from './state.js';

Template.Shell.helpers({
    project: () => currentProject(),
    here: () => whoIsHere().map(user => Object.assign({ initial: (user.username || '?').charAt(0).toUpperCase() }, user)),
    avatar: function() {
        const user = Meteor.user();
        return user && user.profile && user.profile.avatar;
    },
    panelExpanded: () => String(panelOpen()),
    // The name of a button that is only an icon has to say what its dot says
    panelLabel: () => i18n.__('shell_panel') + (newMessages() ? ': ' + i18n.__('shell_new_messages') : '')
});

Template.Shell.events({
    'click .omp-shell-panel-toggle': function() {
        if (panelOpen()) closePanel(); else openPanel();
    },
    'click .omp-shell-signout': function() {
        Meteor.logout(() => Router.go('/'));
    }
});

// The account menu (a <details>) closes with a click elsewhere, or Escape
Template.Shell.onRendered(function() {
    const instance = this;
    const close = function(event) {
        const menu = instance.find('.omp-shell-account');
        if (!menu || !menu.open) return;
        if (event.type === 'keydown') {
            if (event.key !== 'Escape') return;
            menu.open = false;
            menu.querySelector('summary').focus();
        } else if (!event.target.closest('.omp-shell-account summary')) {
            menu.open = false;
        }
    };
    ['click', 'keydown'].forEach(type => document.addEventListener(type, close));
    instance.view.onViewDestroyed(() => ['click', 'keydown'].forEach(type => document.removeEventListener(type, close)));
});
