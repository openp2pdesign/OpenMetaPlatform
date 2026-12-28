// Presence on the client (platform 0.4; the server side is server/presence.js).
//
// - trackPresence(templateInstance): the project page calls it once; while
//   the page is open it subscribes to projectPresence for its project and
//   sends the heartbeat. Everything stops with the template.
// - setEditing(key, entries): what one form (key: any string of its own) is
//   editing, [{ itemId, field }] (itemId null: a field of the project), or []
//   when it closes. The heartbeat sends the union of all the forms' entries,
//   at once when it changes.
// - editorsOf(itemId, field): reactive, the users editing that field now in
//   another session (another browser window, the same user's too; never this
//   one): [{ userId, username, color }].
// - whoIsHere(): reactive, the users who have the current project open
//   (each once, the user too, with `me: true`).
// - userColor(userId): each user's colour (the same everywhere).
// - presenceMarkers(templateInstance, { itemId, root, hold }): outlines the
//   [data-field] elements of the template (or of root()) that others are
//   editing, in their colour, with a label "X is editing this now". hold()
//   (optional, reactive): while it is true the markers stay as they are.
import { Meteor } from 'meteor/meteor';
import { Tracker } from 'meteor/tracker';
import { ReactiveVar } from 'meteor/reactive-var';
import { i18n } from 'meteor/universe:i18n';
import { ProjectPresence, PRESENCE_BEAT_MS } from '/lib/collections/project_presence.js';
import { currentProjectId } from './current_project.js';

// --omp-user-1 to -9 (imports/platform/look/look.css): readable with white
// text on them. As a value, for what is drawn with code
const COLORS = 9;

export const userColor = function(userId) {
    let hash = 0;
    const text = String(userId || '');
    for (let i = 0; i < text.length; i++) {
        hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    }
    return getComputedStyle(document.documentElement).getPropertyValue('--omp-user-' + (hash % COLORS + 1)).trim();
};

// key -> [{ itemId, field }]
const sources = new Map();
const sourcesChanged = new ReactiveVar(0);

const editingNow = function() {
    const seen = new Set();
    const entries = [];
    sources.forEach(function(list) {
        list.forEach(function(entry) {
            const id = (entry.itemId || '') + '\u0000' + entry.field;
            if (!seen.has(id)) {
                seen.add(id);
                entries.push({ itemId: entry.itemId || null, field: entry.field });
            }
        });
    });
    return entries;
};

const sameEntries = (a, b) => a.length === b.length && a.every(function(entry, i) {
    return (entry.itemId || null) === (b[i].itemId || null) && entry.field === b[i].field;
});

export const setEditing = function(key, entries) {
    const list = (entries || []).filter(entry => entry && entry.field);
    const old = sources.get(key) || [];
    if (sameEntries(old, list)) return;
    if (list.length) {
        sources.set(key, list);
    } else {
        sources.delete(key);
    }
    sourcesChanged.set(sourcesChanged.get() + 1);
};

export const trackPresence = function(instance) {
    // Changed to subscribe again when the heartbeat finds the presence swept
    const generation = new ReactiveVar(0);
    let subscription = null;
    let lastSent = null;
    const beat = function(force) {
        const projectId = currentProjectId();
        if (!projectId || !Meteor.userId() || !subscription || !subscription.ready()) return;
        const editing = editingNow();
        const key = projectId + JSON.stringify(editing);
        if (!force && key === lastSent) return;
        lastSent = key;
        const ready = subscription;
        Meteor.call('presenceBeat', projectId, editing, function(error, found) {
            if (!error && found === false && ready === subscription) {
                lastSent = null;
                generation.set(generation.get() + 1);
            }
        });
    };
    instance.autorun(function() {
        const projectId = currentProjectId();
        const gen = generation.get();
        if (!projectId || !Meteor.userId()) {
            subscription = null;
            return;
        }
        subscription = instance.subscribe('projectPresence', projectId, gen);
        lastSent = null;
    });
    // The fields being edited changed: tell the others at once
    instance.autorun(function() {
        sourcesChanged.get();
        if (subscription && subscription.ready()) {
            Tracker.nonreactive(() => beat(false));
        }
    });
    const timer = Meteor.setInterval(() => beat(true), PRESENCE_BEAT_MS);
    // The page goes (reload, another address, closed): say at once that it
    // edits nothing. The server may notice the closed connection only at its
    // heartbeat, and the presence would show the field until then
    const onPageHide = function() {
        const projectId = currentProjectId();
        if (projectId && Meteor.userId() && subscription) Meteor.call('presenceBeat', projectId, [], () => {});
    };
    window.addEventListener('pagehide', onPageHide);
    instance.view.onViewDestroyed(function() {
        Meteor.clearInterval(timer);
        window.removeEventListener('pagehide', onPageHide);
    });
};

export const editorsOf = function(itemId, field) {
    const projectId = currentProjectId();
    if (!projectId) return [];
    const byUser = new Map();
    // Presence is per connection: this one's is never shown (DDP's session id
    // is the server's connection.id)
    ProjectPresence.find({
        projectId: projectId,
        connectionId: { $ne: Meteor.connection._lastSessionId || null },
        editing: { $elemMatch: { itemId: itemId || null, field: field } }
    }, {
        sort: { username: 1 }
    }).forEach(function(presence) {
        if (!byUser.has(presence.userId)) {
            byUser.set(presence.userId, {
                userId: presence.userId,
                username: presence.username,
                color: userColor(presence.userId)
            });
        }
    });
    return Array.from(byUser.values());
};

export const whoIsHere = function() {
    const projectId = currentProjectId();
    if (!projectId) return [];
    const byUser = new Map();
    ProjectPresence.find({ projectId: projectId }, { sort: { username: 1 } }).forEach(function(presence) {
        if (!byUser.has(presence.userId)) {
            byUser.set(presence.userId, {
                userId: presence.userId,
                username: presence.username,
                color: userColor(presence.userId),
                me: presence.userId === Meteor.userId()
            });
        }
    });
    return Array.from(byUser.values());
};

// Where a field shows: the element itself, or the box of a select2 that
// replaces a select (the select is hidden)
export const fieldAnchor = function(element) {
    const next = element.nextElementSibling;
    return next && next.classList.contains('select2-container') ? next : element;
};

// The markers of one field element: an outline in the first editor's
// colour, and one label per editor right after the element (or its select2
// box)
const LABELS = 'omp-presence-labels';
const markField = function(element, editors) {
    const field = element.getAttribute('data-field');
    const anchor = fieldAnchor(element);
    const outlined = anchor === element ? element : (anchor.querySelector('.select2-selection') || anchor);
    let labels = null;
    for (let next = anchor.nextElementSibling; next; next = next.nextElementSibling) {
        if (next.classList.contains(LABELS) && next.getAttribute('data-for') === field) {
            labels = next;
            break;
        }
    }
    if (!editors.length) {
        outlined.classList.remove('omp-presence-editing');
        outlined.style.removeProperty('--omp-presence-color');
        if (labels) labels.remove();
        return;
    }
    outlined.classList.add('omp-presence-editing');
    outlined.style.setProperty('--omp-presence-color', editors[0].color);
    if (!labels) {
        labels = document.createElement('div');
        labels.className = LABELS;
        labels.setAttribute('data-for', field);
        labels.setAttribute('aria-live', 'polite');
        anchor.insertAdjacentElement('afterend', labels);
    }
    labels.textContent = '';
    editors.forEach(function(editor) {
        const label = document.createElement('span');
        label.className = 'badge omp-presence-label';
        label.style.backgroundColor = editor.color;
        label.dataset.userId = editor.userId;
        label.textContent = i18n.__('presence_editing', { user_name: editor.username });
        labels.appendChild(label);
    });
};

export const presenceMarkers = function(instance, options) {
    const itemIdOf = typeof options.itemId === 'function' ? options.itemId : () => options.itemId;
    const rootOf = options.root || (() => instance.firstNode && instance.firstNode.parentNode);
    instance.autorun(function() {
        if (options.hold && options.hold()) return;
        const itemId = itemIdOf();
        const root = rootOf();
        if (!root) return;
        root.querySelectorAll('[data-field]').forEach(function(element) {
            markField(element, editorsOf(itemId, element.getAttribute('data-field')));
        });
    });
    instance.view.onViewDestroyed(function() {
        const root = rootOf();
        if (root) {
            root.querySelectorAll('.' + LABELS).forEach(labels => labels.remove());
        }
    });
};
