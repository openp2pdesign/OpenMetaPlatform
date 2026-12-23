// The chat dock (platform 0.4): its state and the rules it follows are in
// client/lib/chat_dock.js. One template, two hosts: the layout's ('page': a
// column on the right from lg up, a drawer below lg) and a column of the
// open modal ('modal').
import { Meteor } from 'meteor/meteor';
import { Tracker } from 'meteor/tracker';
import { ReactiveVar } from 'meteor/reactive-var';
import { i18n } from 'meteor/universe:i18n';
import { Chats } from 'meteor/cesarve:simple-chat/collections';
import { SimpleChat } from 'meteor/cesarve:simple-chat/config';
import { currentProjectId, currentProject } from '../../lib/current_project.js';
import { dockState, projectRoom, roomTitle, setDockOn, dockIsOn, dockInModal, shellDock, setDockUnread } from '../../lib/chat_dock.js';

// Unread messages are counted among the last messages of each room that
// simple-chat's window loads (its limit, 50): a larger subscription would
// put more messages in the room's window than its own page (and break its
// "Load more")
const UNREAD_WINDOW = () => SimpleChat.options.limit;
const DESKTOP = '(min-width: 992px)';

const me = () => Meteor.user() && Meteor.user().username;
const roomOfTab = function(tab) {
    const projectId = currentProjectId();
    if (!projectId) return null;
    return tab === 'item' ? dockState.itemRoom() : projectRoom(projectId);
};
// The messages of a room the user has not seen (others' messages, not
// marked as viewed by them: simple-chat's viewedBy)
const unreadSelector = function(roomId) {
    const username = me();
    return {
        roomId: roomId,
        message: { $exists: true },
        username: { $ne: username },
        viewedBy: { $ne: username }
    };
};
// Whether the page's dock can be seen now
const pageDockVisible = instance => shellDock() ? shellDock().visible() : instance.desktop.get() || instance.drawerOpen.get();
const unreadCount = roomId => roomId ? Chats.find(unreadSelector(roomId)).count() : 0;

const totalUnread = function(instance) {
    const rooms = [roomOfTab('project'), roomOfTab('item')].filter(Boolean);
    const visible = pageDockVisible(instance);
    return rooms.filter(roomId => !visible || roomId !== dockState.shownRoom())
        .reduce((total, roomId) => total + unreadCount(roomId), 0);
};

Template.ChatDock.onCreated(function() {
    const instance = this;
    instance.host = (instance.data && instance.data.host) || 'page';
    instance.drawerOpen = new ReactiveVar(false);
    instance.desktop = new ReactiveVar(window.matchMedia(DESKTOP).matches);
    instance.media = window.matchMedia(DESKTOP);
    instance.onMedia = event => instance.desktop.set(event.matches);
    instance.media.addEventListener('change', instance.onMedia);

    if (instance.host === 'page') {
        // On a project page the user can read, for a logged-in user
        instance.autorun(function() {
            const on = !!(currentProjectId() && Meteor.userId() && currentProject());
            setDockOn(on);
            document.body.classList.toggle('omp-has-dock', on && !shellDock());
        });
        if (shellDock()) instance.autorun(() => setDockUnread(dockIsOn() ? totalUnread(instance) : 0));
    }
    // The messages of both tabs' rooms, for their unread counts
    instance.autorun(function() {
        if (!dockIsOn()) return;
        [roomOfTab('project'), roomOfTab('item')].forEach(function(roomId) {
            if (roomId) instance.subscribe('simpleChats', roomId, UNREAD_WINDOW());
        });
    });
    // What the user sees in the shown room is marked as viewed (only by the
    // dock that is visible: the page's from lg up or with its drawer open,
    // or the modal's)
    const marked = new Set();
    instance.autorun(function() {
        if (!dockIsOn()) return;
        const visible = instance.host === 'modal' ? true :
            !dockInModal() && pageDockVisible(instance);
        const roomId = dockState.shownRoom();
        const username = me();
        if (!visible || !roomId || !username) return;
        Chats.find(unreadSelector(roomId), { fields: { _id: 1 } }).forEach(function(message) {
            if (marked.has(message._id)) return;
            marked.add(message._id);
            Meteor.call('SimpleChat.messageViewed', message._id, username, function(error) {
                if (error) marked.delete(message._id);
            });
        });
    });
});

Template.ChatDock.onRendered(function() {
    const instance = this;
    if (instance.host === 'page') {
        // Below the fixed navbar
        instance.placeDock = function() {
            const navbar = document.querySelector('.navbar.fixed-top');
            if (navbar) document.body.style.setProperty('--omp-dock-top', Math.round(navbar.getBoundingClientRect().bottom) + 'px');
        };
        instance.placeDock();
        window.addEventListener('resize', instance.placeDock);
        // The drawer (below lg)
        instance.onDrawer = event => {
            if (event.target && event.target.id === 'omp-chat-dock') instance.drawerOpen.set(event.type === 'shown.bs.offcanvas');
        };
        document.addEventListener('shown.bs.offcanvas', instance.onDrawer);
        document.addEventListener('hidden.bs.offcanvas', instance.onDrawer);
    }
    // What the user was typing comes along when the dock is rendered again
    // (from the page's dock to the modal's, and back). The chat
    // window's input is rendered a little later than the dock: wait for it.
    instance.autorun(function() {
        dockState.shownRoom();
        dockInModal();
        let tries = 0;
        const restore = function() {
            if (instance.view.isDestroyed) return;
            const input = instance.find('.omp-chat-dock-body #simple-chat-message');
            if (!input) {
                if (++tries < 40) Meteor.setTimeout(restore, 50);
                return;
            }
            const draft = dockState.draft();
            if (!input.value && draft) input.value = draft;
        };
        Tracker.nonreactive(() => Tracker.afterFlush(restore));
    });
});

Template.ChatDock.onDestroyed(function() {
    this.media.removeEventListener('change', this.onMedia);
    if (this.host === 'page') {
        setDockOn(false);
        document.body.classList.remove('omp-has-dock');
        window.removeEventListener('resize', this.placeDock);
        document.removeEventListener('shown.bs.offcanvas', this.onDrawer);
        document.removeEventListener('hidden.bs.offcanvas', this.onDrawer);
    }
});

Template.ChatDock.helpers({
    shown: function() {
        return dockIsOn();
    },
    host: function() {
        return Template.instance().host;
    },
    // With the "Chat" button and the drawer's close button (not in the shell)
    isPage: function() {
        return Template.instance().host === 'page' && !shellDock();
    },
    dockId: function() {
        return Template.instance().host === 'page' ? 'omp-chat-dock' : 'omp-chat-dock-modal';
    },
    hostClasses: function() {
        if (Template.instance().host === 'page' && shellDock()) return 'omp-chat-shell' + (shellDock().visible() ? ' omp-chat-shown' : '');
        return Template.instance().host === 'page' ? 'omp-chat-page offcanvas-lg offcanvas-end' : 'omp-chat-modal';
    },
    inModal: function() {
        return Template.instance().host === 'page' && dockInModal();
    },
    title: function() {
        if (dockState.activeTab() === 'item' && dockState.itemRoom()) {
            return roomTitle(dockState.itemRoom()) || i18n.__('chat_this_item');
        }
        return i18n.__('chat_whole_project');
    },
    projectActive: function() {
        return dockState.activeTab() !== 'item' || !dockState.itemRoom();
    },
    itemActive: function() {
        return dockState.activeTab() === 'item' && !!dockState.itemRoom();
    },
    noItem: function() {
        return dockState.itemRoom() ? null : 'disabled';
    },
    unread: function(tab) {
        // The shown tab's messages are being read
        const roomId = roomOfTab(tab);
        if (!roomId || roomId === dockState.shownRoom()) return 0;
        return unreadCount(roomId);
    },
    totalUnread: function() {
        return totalUnread(Template.instance());
    },
    offer: function() {
        return dockState.offer();
    },
    offerTitle: function() {
        const offer = dockState.offer();
        return offer && offer.roomId ? (roomTitle(offer.roomId) || i18n.__('chat_this_item')) : i18n.__('chat_whole_project');
    },
    shownRooms: function() {
        const roomId = dockState.shownRoom();
        return roomId ? [{ _id: roomId }] : [];
    },
    username: function() {
        return me();
    },
    fullName: function() {
        const user = Meteor.user();
        const profile = (user && user.profile) || {};
        return [profile.firstName, profile.lastName].filter(Boolean).join(' ') || me();
    },
    avatar: function() {
        const user = Meteor.user();
        return user && user.profile && user.profile.avatar;
    }
});

// What the user types (the dock never switches room while it is not empty)
const readDraft = function(instance) {
    Meteor.defer(function() {
        const input = instance.find('#simple-chat-message');
        dockState.setDraft(input ? input.value : '');
    });
};

Template.ChatDock.events({
    'click .omp-chat-dock-tabs [data-tab]': function(event) {
        event.preventDefault();
        dockState.showTab(event.currentTarget.getAttribute('data-tab'));
    },
    'click .omp-chat-switch': function(event) {
        event.preventDefault();
        dockState.acceptOffer();
    },
    'click .omp-chat-stay': function(event) {
        event.preventDefault();
        dockState.declineOffer();
    },
    'input #simple-chat-message, keyup #simple-chat-message, click #message-send': function(event, instance) {
        readDraft(instance);
    }
});
