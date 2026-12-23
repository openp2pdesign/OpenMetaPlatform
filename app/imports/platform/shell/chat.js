// The chat in the shell: the Chat tab of the panel shows the chat dock
// (client/templates/chat_dock, host 'panel') only while it can be seen, so
// that a hidden message is never marked as read. What the user was typing is
// in dockState (client/lib/chat_dock.js) and comes back with the tab. While
// the tab is closed, this module still listens for new messages, for the dot
// on what opens the chat. With a modal open the chat is a column of the
// modal, as without the shell (client/lib/modal.js).
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { SimpleChat } from 'meteor/cesarve:simple-chat/config';
import { currentProject, currentProjectId } from '/client/lib/current_project.js';
import { dockState, projectRoom, contextRoom, setDockOn, dockIsOn, dockInModal, unreadMessages, browserTabVisible } from '/client/lib/chat_dock.js';
import { chatShown } from './state.js';

// The whole project's room, and that of what is selected or open (the dock's
// "This item" may still be the last one, while the user types a message)
const rooms = () => dockIsOn() ? [...new Set([projectRoom(currentProjectId()), dockState.itemRoom(), contextRoom()])].filter(Boolean) : [];

// Whether there are messages the user has not seen, those shown right now
// left out: they are about to be marked as read
export const newMessages = function() {
    const reading = dockInModal() || (chatShown() && browserTabVisible()) ? dockState.shownRoom() : null;
    return rooms().some(roomId => roomId !== reading && unreadMessages(roomId).count() > 0);
};

Template.Shell.onCreated(function() {
    const instance = this;
    // On a project page the user can read, for a logged-in user
    instance.autorun(() => setDockOn(currentProjectId() && Meteor.userId() && currentProject()));
    // As many messages as the chat window loads: more would break its "Load more"
    instance.autorun(() => rooms().forEach(roomId => instance.subscribe('simpleChats', roomId, SimpleChat.options.limit)));
});
Template.Shell.onDestroyed(() => setDockOn(false));

Template.ShellDot.helpers({
    on: newMessages
});

// simple-chat's window (0.6.3) leaves its listeners on `window` when it is
// removed. Here it comes and goes with the tab: the old ones would run for
// each new message, fail on the removed window and stop the new one's. Its
// onRendered runs before this one, so its listeners are the last added.
// It also stops following new messages in a window more than 350px high: it
// takes the distance from the window's top, not its bottom, to the last
// message. A second listener on the same element, after its own, puts it right
Template.SimpleChatWindow.onRendered(function() {
    const events = $._data(window, 'events') || {};
    const types = ['SimpleChat'].concat(this.showViewed ? ['resize', 'scroll', 'focus'] : []);
    this.windowListeners = types.map(type => [type, (events[type] || []).slice(-1)[0]]).filter(([, listener]) => listener);
    this.$('.direct-chat-messages').on('scroll', event => {
        const box = event.currentTarget;
        this.endScroll = box.scrollHeight - box.scrollTop - box.clientHeight < 350;
    });
});
Template.SimpleChatWindow.onDestroyed(function() {
    (this.windowListeners || []).forEach(([type, listener]) => $(window).off(type, listener.handler));
});
