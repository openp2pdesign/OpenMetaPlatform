// What is selected in the shell, and its form in the Details tab. The form's
// rules (the others' changes, conflicts, "X is editing this now") are
// formSession's (client/lib/form_session.js), as in the modals. Selecting
// something else while there are unsaved changes asks first; the Chat tab
// follows what is selected (client/lib/chat_dock.js).
// What can be selected: two parts of the project (PARTS), and the product's
// items, with the fields of its projectPage.itemForms (productItem, newItem).
import { Template } from 'meteor/templating';
import { Meteor } from 'meteor/meteor';
import { ReactiveVar } from 'meteor/reactive-var';
import { Random } from 'meteor/random';
import { Session } from 'meteor/session';
import { Tracker } from 'meteor/tracker';
import { i18n } from 'meteor/universe:i18n';
import PNotify from 'pnotify';
import { Projects } from '/lib/collections/projects.js';
import { productItems } from '/lib/product.js';
import { projectPage } from '/client/product.js';
import { currentProject, currentProjectId, setSelectedItemId } from '/client/lib/current_project.js';
import { formSession } from '/client/lib/form_session.js';
import { setPageItems, findItem, roomTitle } from '/client/lib/chat_dock.js';
import { openPanel, closePanel, isWide, activeView } from './state.js';

// The parts of the project that are edited here, each with one edit button.
// room: the element of its chat room (<projectId>-<room>), the same as the
// field editor's (client/templates/modals/project/edit_html)
const PARTS = [{
    _id: 'heading',
    label: 'shell_item_heading',
    room: 'title',
    fields: [{ name: 'title', label: 'shell_field_title' }, { name: 'release', label: 'shell_field_release' }]
}, {
    _id: 'description',
    label: 'shell_item_description',
    room: 'description',
    fields: [{ name: 'description', label: 'shell_field_description', long: true }]
}];
export const itemOfField = name => PARTS.find(item => item.fields.some(field => field.name === name));

// One of the product's items; a new one is not in the project until it is
// saved: it has an id of its own, for the others' markers
export const productItem = (kind, itemId) => ({
    _id: itemId,
    kind: kind,
    room: itemId,
    fields: projectPage.itemForms[kind].fields
});
export const newItem = kind => Object.assign(productItem(kind, Random.id()), { isNew: true, room: null });

// The document whose fields the form edits (undefined: deleted)
const read = function(projectId, item) {
    const project = Projects.findOne({ '_id': projectId });
    if (!project || !item.kind) return project;
    if (item.isNew) return {};
    const found = findItem(project, item._id);
    return found ? found.item : undefined;
};
// What to call it: "Description", "Note: Watering", "New: Note"
const titleOf = function(item) {
    if (!item.kind) return i18n.__(item.label);
    const name = i18n.__(productItems[item.kind].name);
    if (item.isNew) return i18n.__('shell_new', { name: name });
    return roomTitle(currentProjectId() + '-' + item.room) || name;
};

const selected = new ReactiveVar(null);
// The question about the unsaved changes: { text(), go() }, go: what the user
// asked for, done after Save or Discard
const next = new ReactiveVar(null);
// Whether the open form has unsaved changes (reactive; isDirty: right now)
const unsaved = new ReactiveVar(false);
export const unsavedChanges = () => unsaved.get();
// The open form (its template instance)
let open = null;

setPageItems({
    room: function() {
        const item = selected.get();
        const projectId = currentProjectId();
        return item && item.room && projectId ? projectId + '-' + item.room : null;
    },
    title: function(room) {
        const item = PARTS.find(entry => entry.room === room);
        return item ? i18n.__(item.label) : null;
    }
});

export const isDirty = () => !!open && Object.keys(open.form.changes()).length > 0;
// The first of these selectors that is in the page
const focus = (...selectors) => Tracker.afterFlush(function() {
    const element = selectors.map(selector => document.querySelector(selector)).find(Boolean);
    if (element) element.focus();
});
const setSelected = function(item) {
    next.set(null);
    selected.set(item);
    setSelectedItemId(item && item.kind && !item.isNew ? item._id : null);
};
const show = function(item) {
    // Deleted while the question was open
    if (!Tracker.nonreactive(() => read(currentProjectId(), item))) {
        done();
        return;
    }
    setSelected(item);
    // Not the field: being in it says "X is editing this now" to the others
    focus('#omp-shell-form-title');
};

const ask = function(text, go) {
    next.set({ text: text, go: go });
    focus('.omp-shell-ask-save');
};
export const select = function(item) {
    openPanel('details');
    const current = selected.get();
    if (current && current._id !== item._id && isDirty()) {
        ask(() => i18n.__('shell_unsaved_next', { name: titleOf(item) }), () => show(item));
    } else {
        show(item);
    }
};
// A new project: its title, ready to be written over (nobody else is here yet:
// the field can have the focus)
export const editTitle = function() {
    select(itemOfField('title'));
    // (twice: after the form's onRendered, which fills the fields)
    Tracker.afterFlush(() => Tracker.afterFlush(function() {
        const field = document.querySelector('.omp-shell-form [data-field="title"]');
        if (!field) return;
        field.focus();
        field.select();
    }));
};
// Something that closes the form for good (leave.js): go() now, or after the
// question (key: its text). The form is gone before go(): nothing is unsaved
export const whenSaved = function(key, go) {
    if (!isDirty()) {
        go();
        return;
    }
    openPanel('details');
    ask(() => i18n.__(key), function() {
        clearSelection();
        closePanel();
        Tracker.flush();
        go();
    });
};
export const asking = () => !!next.get();
// The question is taken back, as with Stay
export const stay = () => next.set(null);
// Another project: nothing selected
export const clearSelection = () => setSelected(null);

// The form is done (saved or cancelled): the drawer or the sheet closes, as
// the modal did, and the focus goes back to the edit button
const done = function() {
    const item = selected.get();
    clearSelection();
    closePanel();
    if (item && isWide()) {
        focus(!item.kind ? '[data-edit-field="' + item.fields[0].name + '"]' :
            item.isNew ? '[data-add-item="' + item.kind + '"]' : '[data-item-id="' + item._id + '"]', '.omp-shell-main');
    }
};

// One notice at a time, where shell.css puts it: not over the panel
let notice = null;
const notify = function(type, text) {
    if (notice) notice.remove();
    notice = new PNotify({
        type: type,
        text: text,
        icon: false,
        addclass: 'pnotify omp-shell-notice',
        stack: false,
        buttons: { closer: true, sticker: false }
    });
    notice.get().click(() => notice.remove());
};

// Adds what is in the form as a new item (nothing written: 'unchanged')
const add = function(instance) {
    const item = instance.data.item;
    const values = Object.fromEntries(item.fields.map(field => [field.name, instance.find('[data-field="' + field.name + '"]').value]));
    if (!Object.values(values).some(value => value.trim())) return Promise.resolve({ status: 'unchanged' });
    return Meteor.callAsync('addItem', instance.projectId, item.kind, values);
};

// Saves the changed fields, or an item that someone deleted as a new one;
// then() only if everything is saved. A conflict (or an item deleted at this
// moment) stays in the form, with formSession's choice
const save = function(instance, then) {
    if (instance.saving) return;
    instance.saving = true;
    const adding = instance.data.item.isNew || instance.gone.get();
    (instance.gone.get() ? add(instance) : instance.form.save()).then(function(result) {
        instance.saving = false;
        if (result.status === 'ok') notify('success', i18n.__('shell_saved'));
        if (instance.view.isDestroyed) return;
        if (result.status === 'ok' || (result.status === 'unchanged' && !adding)) {
            then();
        } else {
            next.set(null);
            focus('.omp-form-notice button', '.omp-shell-save-new', '.omp-shell-form [data-field]');
        }
    }, function(error) {
        instance.saving = false;
        next.set(null);
        notify('error', i18n.__('shell_save_error') + (error.reason ? ' ' + error.reason : ''));
    });
};

Template.ShellDetails.helpers({
    // As a list: another item is another form
    selection: () => selected.get() ? [selected.get()] : [],
    help: () => activeView().help
});

// The items of the kinds that have a form: { kind, id, title, text, kindName }
const listItems = function(project) {
    return Object.keys(projectPage.itemForms).flatMap(function(kind) {
        const { chain, id, name } = productItems[kind];
        const lists = chain.length === 1 ? [project[chain[0]]] : (project[chain[0]] || []).map(parent => parent[chain[1]]);
        const [first, second] = projectPage.itemForms[kind].fields.map(field => field.name);
        const kindName = i18n.__(name) || name;
        return lists.flatMap(list => list || []).map(item => ({
            kind: kind, id: item[id], title: item[first] || kindName, text: second && item[second], kindName: kindName
        }));
    });
};
Template.ShellItems.onCreated(function() {
    this.search = new ReactiveVar('');
});
Template.ShellItems.helpers({
    any: () => listItems(currentProject() || {}).length > 0,
    items: function() {
        const words = Template.instance().search.get().trim().toLowerCase();
        return listItems(currentProject() || {}).filter(item => !words || [item.title, item.text, item.kindName].join(' ').toLowerCase().includes(words));
    }
});
Template.ShellItems.events({
    'input input': (event, instance) => instance.search.set(event.currentTarget.value)
});

Template.ShellForm.helpers({
    asking: () => !!next.get(),
    askText: () => next.get() ? next.get().text() : '',
    title: function() {
        return titleOf(this.item);
    },
    discussLabel: function() {
        return i18n.__('shell_discuss', { name: titleOf(this.item) });
    },
    // One of the product's items that someone deleted: it can be saved as new
    gone: () => Template.instance().gone.get(),
    // Not in the project: nothing to discuss
    unsavedItem: function() {
        return this.item.isNew || Template.instance().gone.get();
    },
    canDelete: function() {
        return this.item.kind && !this.item.isNew && !Template.instance().gone.get();
    }
});

Template.ShellForm.events({
    'submit form': function(event, instance) {
        event.preventDefault();
        // Something else may be selected while it waits for the answer (the
        // saved item is already in the page): then that is shown, as after
        // the question's Save
        if (!next.get()) save(instance, () => next.get() ? next.get().go() : done());
    },
    'click .omp-shell-cancel': function() {
        if (isDirty()) ask(() => i18n.__('shell_unsaved_cancel'), done);
        else done();
    },
    // (Stay may have been pressed while it was saving)
    'click .omp-shell-ask-save': (event, instance) => save(instance, () => next.get() && next.get().go()),
    'click .omp-shell-ask-discard': () => next.get().go(),
    'click .omp-shell-ask-stay': function(event, instance) {
        stay();
        focus('.omp-shell-form [data-field="' + Object.keys(instance.form.changes())[0] + '"]');
    },
    'click .omp-shell-delete': function() {
        // The chat stays on the item while the modal is open
        Session.set('discussionToShow', currentProjectId() + '-' + this.item.room);
        Modal.show('ShellConfirmDelete', { item: this.item });
    }
});

Template.ShellForm.onCreated(function() {
    this.projectId = currentProjectId();
    this.gone = new ReactiveVar(false);
});
Template.ShellForm.onRendered(function() {
    const projectId = this.projectId;
    const item = this.data.item;
    this.form = formSession(this, {
        projectId: projectId,
        kind: item.kind,
        itemId: item.kind && item._id,
        read: () => read(projectId, item),
        save: item.isNew && (() => add(this)),
        deletedText: item.kind && i18n.__('shell_gone'),
        root: () => this.find('form'),
        changed: () => this.form && unsaved.set(Object.keys(this.form.changes()).length > 0),
        changedBy: function() {
            const project = Projects.findOne({ '_id': projectId }, { fields: { lastUpdatedBy: 1 } });
            return project && project.lastUpdatedBy;
        }
    });
    this.autorun(() => this.gone.set(!!item.kind && this.form.deleted()));
    open = this;
    unsaved.set(false);
});
Template.ShellForm.onDestroyed(function() {
    if (open !== this) return;
    open = null;
    unsaved.set(false);
});

// {{> UnsavedMark field="title"}}, {{> UnsavedMark kind="notes" id=note.id}},
// and without an id for a new item: "Unsaved", next to what the open form edits
Template.UnsavedMark.helpers({
    on: function() {
        const item = selected.get();
        if (!item || !unsaved.get()) return false;
        if (this.field) return !item.kind && item.fields.some(field => field.name === this.field);
        return item.kind === this.kind && (this.id ? !item.isNew && item._id === this.id : !!item.isNew);
    }
});

Template.ShellConfirmDelete.helpers({
    title: function() {
        return titleOf(this.item);
    }
});
Template.ShellConfirmDelete.events({
    'click .omp-shell-confirm-delete': function(event, instance) {
        const item = this.item;
        Modal.hide(instance);
        // The form closes first: it would say that someone else deleted it
        if (selected.get() && selected.get()._id === item._id) done();
        Meteor.callAsync('removeItem', currentProjectId(), item.kind, item._id).then(
            () => notify('success', i18n.__('shell_deleted')),
            () => notify('error', i18n.__('shell_delete_error')));
    }
});
// The modal had the focus: back to the form, or to the page
Template.ShellConfirmDelete.onDestroyed(() => focus('.omp-shell-delete', '.omp-shell-main'));
