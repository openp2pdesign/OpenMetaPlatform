// The shell's header: the brand, the project's title, who is here, the
// panel's button (a tablet's), the account menu
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { currentProject } from '/client/lib/current_project.js';
import { whoIsHere } from '/client/lib/presence.js';
import { i18n } from 'meteor/universe:i18n';
import { newMessages } from './chat.js';
import { unsavedChanges } from './details.js';
import { leave } from './leave.js';
import { panelOpen, sheetOpen, openPanel, closePanel, activeView } from './state.js';
import { brandDisplay } from '/lib/product.js';
import { getLanguage } from '/client/lib/i18n.js';

// The name of the button that opens the panel, with what its marks say
export const panelLabel = () => [i18n.__('shell_panel')].concat(unsavedChanges() ? i18n.__('shell_unsaved_mark') : [],
    newMessages() ? i18n.__('shell_new_messages') : []).join(': ');

Template.Shell.helpers({
    project: () => currentProject(),
    here: () => whoIsHere().map(user => Object.assign({ initial: (user.username || '?').charAt(0).toUpperCase() }, user)),
    avatar: function() {
        const user = Meteor.user();
        return user && user.profile && user.profile.avatar;
    },
    panelExpanded: () => String(panelOpen()),
    behind: () => sheetOpen() ? 'true' : null,
    unsaved: () => unsavedChanges(),
    panelLabel: () => panelLabel()
});

Template.Shell.events({
    'click .omp-shell-panel-toggle': function() {
        if (panelOpen()) closePanel(); else openPanel();
    },
    'click .omp-shell-signout': () => leave(() => Meteor.logout(() => Router.go('/')))
});

// The browser's title: "Notes · Community garden · OpenMetaTemplate"; the other
// pages have the brand's only, which comes back with them
Template.Shell.onCreated(function() {
    this.autorun(function() {
        getLanguage();
        const project = currentProject();
        document.title = (project ? [i18n.__(activeView().label), project.title] : []).concat(brandDisplay.pageTitle).filter(Boolean).join(' · ');
    });
    this.view.onViewDestroyed(() => { document.title = brandDisplay.pageTitle; });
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
