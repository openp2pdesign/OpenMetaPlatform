// The chat dock's state (platform 0.4, docs/platform/REALTIME.md section 13):
// the project's chat, always at hand on a project page, also while a modal
// is open. The template is client/templates/chat_dock/.
//
// Rooms are the platform's discussion rooms (simple-chat, server/chat.js):
// <projectId>-<element>. The dock has two tabs:
// - "Whole project": the room <projectId>-project;
// - "This item": the room of what is open: the modals set
//   Session 'discussionToShow' to their element's room when they open (the
//   field editor: <projectId>-<field>; OpenMetaDesign's activity, flow and
//   contradiction modals: <projectId>-<item id>), and the dock follows it
//   while a modal is open.
// It never switches by itself while the user is typing a message in it: it
// offers the switch instead.
//
// With a modal open, the dock is a column inside the modal (the author's
// choice, 9 December 2026: the modal keeps its focus trap, and everything
// the user can reach is inside the dialog); the page's dock then says that
// the chat is in the open window.
import { Meteor } from 'meteor/meteor';
import { Tracker } from 'meteor/tracker';
import { ReactiveVar } from 'meteor/reactive-var';
import { Session } from 'meteor/session';
import { i18n } from 'meteor/universe:i18n';
import { Chats } from 'meteor/cesarve:simple-chat/collections';
import { Projects } from '/lib/collections/projects.js';
import { Discussions } from '/lib/collections/discussions.js';
import { productItems } from '/lib/product.js';
import { currentProject, currentProjectId } from './current_project.js';

// The element of the whole project's room (updateDiscussion names it "Whole
// project"; no product item or field may be called "project")
export const PROJECT_ELEMENT = 'project';
export const projectRoom = projectId => projectId + '-' + PROJECT_ELEMENT;

// ---------------- what is open
// The modals open now (Modal.show / hidden, client/lib/modal.js)
const openModals = new ReactiveVar(0);
// Whether the dock is shown on this page (the template says so)
const dockOn = new ReactiveVar(false);
export const setDockOn = value => dockOn.set(!!value);
export const dockIsOn = () => dockOn.get();

// Whether the page is in a visible tab of the browser (reactive)
const tabVisible = new ReactiveVar(!document.hidden);
document.addEventListener('visibilitychange', () => tabVisible.set(!document.hidden));
export const browserTabVisible = () => tabVisible.get();

// The messages of a room the user has not seen (others' messages, not
// marked as viewed by them: simple-chat's viewedBy), among those on the
// client
export const unreadMessages = function(roomId, options) {
    const user = Meteor.user();
    const username = user && user.username;
    return Chats.find({
        roomId: roomId,
        message: { $exists: true },
        username: { $ne: username },
        viewedBy: { $ne: username }
    }, options);
};

// The room's element, and what to call it: "Whole project", "Field:
// <name>", "<item name>: <label>"; null if the element is neither the
// project's room, a field of the project nor one of its items (e.g. a new
// activity not saved yet)
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);
// One of the product's items, of any kind: { definition, item }, or null
export const findItem = function(project, elementId) {
    for (const kind of Object.keys(productItems)) {
        const definition = productItems[kind];
        const lists = definition.chain.length === 1 ? [project[definition.chain[0]] || []] :
            (project[definition.chain[0]] || []).map(parent => parent[definition.chain[1]] || []);
        for (const list of lists) {
            const item = list.find(candidate => candidate && candidate[definition.id] === elementId);
            if (item) return { definition: definition, item: item };
        }
    }
    return null;
};
export const roomTitle = function(roomId) {
    const projectId = currentProjectId();
    if (!roomId || !projectId || roomId.indexOf(projectId + '-') !== 0) return null;
    const elementId = roomId.slice(projectId.length + 1);
    if (elementId === PROJECT_ELEMENT) return i18n.__('chat_whole_project');
    const pageTitle = pageItems.get().title(elementId);
    if (pageTitle) return pageTitle;
    const project = currentProject();
    if (!project) return null;
    const found = findItem(project, elementId);
    if (found) {
        const label = found.definition.label ? found.item[found.definition.label] : '';
        return capitalize(i18n.__(found.definition.name) || found.definition.name) + (label ? ': ' + label : '');
    }
    if (Object.prototype.hasOwnProperty.call(project, elementId) && typeof project[elementId] !== 'object') {
        return i18n.__('chat_field', { name: elementId });
    }
    const discussion = Discussions.findOne({ roomId: roomId });
    return discussion ? discussion.attachedToDescription : null;
};

// What is selected on the page itself, without a modal (the shell's Details,
// imports/platform/shell/details.js): room(), reactive, its room or null, and
// title(elementId), the title of a room of the page's items, or null
const pageItems = new ReactiveVar({ room: () => null, title: () => null });
export const setPageItems = items => pageItems.set(items);

// The room of what is open (a modal's element) or selected, or null
export const contextRoom = function() {
    if (!openModals.get()) return pageItems.get().room();
    const roomId = Session.get('discussionToShow');
    return roomId && roomTitle(roomId) ? roomId : null;
};

// ---------------- the dock's state
const activeTab = new ReactiveVar('project');   // 'project' or 'item'
const itemRoom = new ReactiveVar(null);         // the room of "This item"
const offer = new ReactiveVar(null);            // { roomId } (null: the whole project) the dock offers to switch to
const draft = new ReactiveVar('');              // what the user is typing in the dock

export const dockState = {
    activeTab: () => activeTab.get(),
    itemRoom: () => itemRoom.get(),
    offer: () => offer.get(),
    draft: () => draft.get(),
    // The room shown now
    shownRoom: function() {
        const projectId = currentProjectId();
        if (!projectId) return null;
        return activeTab.get() === 'item' && itemRoom.get() ? itemRoom.get() : projectRoom(projectId);
    },
    setDraft: value => draft.set(value || ''),
    showTab: function(tab) {
        if (tab === 'item' && !itemRoom.get()) return;
        activeTab.set(tab);
    },
    acceptOffer: function() {
        const wanted = offer.get();
        if (wanted) follow(wanted.roomId);
        offer.set(null);
    },
    declineOffer: () => offer.set(null)
};

// Shows the room of what is open (null: the whole project)
const follow = function(roomId) {
    if (roomId) {
        itemRoom.set(roomId);
        activeTab.set('item');
    } else {
        itemRoom.set(null);
        activeTab.set('project');
    }
};

// Follows what is open, unless the user is typing: then it offers
Tracker.autorun(function() {
    const roomId = contextRoom();
    Tracker.nonreactive(function() {
        const shown = dockState.shownRoom();
        const wanted = roomId || (currentProjectId() ? projectRoom(currentProjectId()) : null);
        if (wanted === shown && (roomId === itemRoom.get() || !roomId)) {
            offer.set(null);
            if (!roomId && activeTab.get() === 'project' && !draft.get()) itemRoom.set(null);
            return;
        }
        if (draft.get().trim()) {
            offer.set({ roomId: roomId });
        } else {
            offer.set(null);
            follow(roomId);
        }
    });
});
// A new project page: the whole project, nothing typed
Tracker.autorun(function() {
    currentProjectId();
    Tracker.nonreactive(function() {
        activeTab.set('project');
        itemRoom.set(null);
        offer.set(null);
        draft.set('');
    });
});

// ---------------- modals (client/lib/modal.js calls these)
// The dock as a column of the modal (rendered into its .modal-dialog)
const modalDocks = new Map();
export const modalShowing = function($modal, options) {
    openModals.set(openModals.get() + 1);
    if (!dockOn.get() || !Meteor.userId()) return options;
    const dialog = $modal.find('.modal-dialog')[0];
    if (dialog && Template.ChatDock) {
        dialog.classList.add('omp-modal-with-chat');
        modalDocks.set($modal[0], Blaze.renderWithData(Template.ChatDock, { host: 'modal' }, dialog));
    }
    return options;
};
export const modalHidden = function($modal) {
    openModals.set(Math.max(0, openModals.get() - 1));
    // Every modal that has a room sets it when it opens (or just before):
    // a modal without one must not inherit the last one's
    if (!openModals.get()) Session.set('discussionToShow', undefined);
    const view = modalDocks.get($modal[0]);
    if (view) {
        modalDocks.delete($modal[0]);
        Blaze.remove(view);
    }
};
// Whether the dock is in a modal now: the page's dock then shows nothing
// (the same chat is in the modal)
export const dockInModal = () => openModals.get() > 0 && dockOn.get();
