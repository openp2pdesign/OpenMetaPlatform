// The shell's header: the logo and the pages of the site (../look/header.html),
// who is here, the chat (a phone's), the user's own menu
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { Tracker } from 'meteor/tracker';
import { currentProject } from '/client/lib/current_project.js';
import { whoIsHere } from '/client/lib/presence.js';
import { i18n } from 'meteor/universe:i18n';
import { newMessages } from './chat.js';
import { unsavedChanges } from './details.js';
import { leave } from './leave.js';
import { sheetOpen, openPanel, activeView } from './state.js';
import { signOut } from '/lib/return_to.js';
import { initialOf } from '../look/header.js';
import { brandDisplay } from '/lib/product.js';
import { getLanguage } from '/client/lib/i18n.js';

// The name of a button that opens the panel, with what its marks say
export const panelLabel = () => [i18n.__('shell_panel')].concat(unsavedChanges() ? i18n.__('shell_unsaved_mark') : [],
    newMessages() ? i18n.__('shell_new_messages') : []).join(': ');

// The other people here: the circles that fit in the header, and a last one,
// "+5", for the rest. On a phone the title is there too, and keeps its width, at
// most a third of the header
const others = () => whoIsHere().filter(user => !user.me).map(user => Object.assign({ initial: initialOf(user.username) }, user));
const TITLE = 1 / 3;
// The room for them, in circles
const room = new ReactiveVar(Infinity);
const measure = function(header) {
    const style = getComputedStyle(header);
    const title = header.querySelector('.omp-header-title');
    const people = header.querySelector('.omp-shell-people');
    const list = people.querySelector('.omp-presence-list');
    // (nobody is signed in any more)
    const account = header.querySelector('.omp-shell-account');
    if (!account || !title) return;
    // The whole title, also when it is cut (not shown: 0)
    const text = document.createRange();
    text.selectNodeContents(title);
    const shown = [...header.children].filter(element => element === people || element.offsetWidth);
    const taken = shown.filter(element => element !== title && element !== people)
        .reduce((sum, element) => sum + element.offsetWidth + parseFloat(getComputedStyle(element).marginLeft), 0);
    const free = header.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) -
        parseFloat(style.columnGap) * (shown.length - 1) - taken -
        Math.min(Math.ceil(text.getBoundingClientRect().width), header.clientWidth * TITLE);
    const circle = parseFloat(getComputedStyle(account.querySelector('.omp-user') || account).width);
    const gap = parseFloat(getComputedStyle(list).columnGap) || 4;
    room.set(Math.max(0, Math.floor(free / (circle + gap))));
};
const shownOthers = function() {
    const list = others();
    return list.length <= room.get() ? list : list.slice(0, Math.max(0, room.get() - 1));
};

Template.Shell.onRendered(function() {
    const header = this.find('.omp-shell-header');
    const observer = new ResizeObserver(() => measure(header));
    observer.observe(header);
    this.autorun(function() {
        currentProject();
        whoIsHere();
        Tracker.afterFlush(() => header.isConnected && measure(header));
    });
    this.view.onViewDestroyed(() => observer.disconnect());
});

Template.Shell.helpers({
    project: () => currentProject(),
    // Once the page has said that the user is here too
    me: () => whoIsHere().find(user => user.me),
    others: () => shownOthers(),
    more: function() {
        const rest = others().slice(shownOthers().length);
        return rest.length ? { number: rest.length, names: rest.map(user => '@' + user.username).join(', ') } : null;
    },
    behind: () => sheetOpen() ? 'true' : null
});

Template.Shell.events({
    'click .omp-shell-chat-button': () => openPanel('chat'),
    'click .omp-shell-signout': () => leave(signOut)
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
