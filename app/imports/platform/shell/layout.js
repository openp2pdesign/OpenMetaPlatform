// The shell's header: the way back to the projects, the project's title, who is
// here (the user first, with the account menu), the chat (a phone's)
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { currentProject } from '/client/lib/current_project.js';
import { whoIsHere } from '/client/lib/presence.js';
import { i18n } from 'meteor/universe:i18n';
import { newMessages } from './chat.js';
import { unsavedChanges } from './details.js';
import { leave } from './leave.js';
import { sheetOpen, openPanel, activeView } from './state.js';
import { initialOf } from '../look/header.js';
import { brandDisplay } from '/lib/product.js';
import { getLanguage } from '/client/lib/i18n.js';

// The name of a button that opens the panel, with what its marks say
export const panelLabel = () => [i18n.__('shell_panel')].concat(unsavedChanges() ? i18n.__('shell_unsaved_mark') : [],
    newMessages() ? i18n.__('shell_new_messages') : []).join(': ');

Template.Shell.helpers({
    project: () => currentProject(),
    // Once the page has said that the user is here too
    me: () => whoIsHere().find(user => user.me),
    others: () => whoIsHere().filter(user => !user.me).map(user => Object.assign({ initial: initialOf(user.username) }, user)),
    behind: () => sheetOpen() ? 'true' : null
});

Template.Shell.events({
    'click .omp-shell-chat-button': () => openPanel('chat'),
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
