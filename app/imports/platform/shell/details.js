// What is selected in the shell, and its form in the Details tab. The form's
// rules (the others' changes, conflicts, "X is editing this now") are
// formSession's (client/lib/form_session.js), as in the modals. Selecting
// something else while there are unsaved changes asks first; the Chat tab
// follows what is selected (client/lib/chat_dock.js).
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { Tracker } from 'meteor/tracker';
import { i18n } from 'meteor/universe:i18n';
import PNotify from 'pnotify';
import { Projects } from '/lib/collections/projects.js';
import { currentProjectId } from '/client/lib/current_project.js';
import { formSession } from '/client/lib/form_session.js';
import { setPageItems } from '/client/lib/chat_dock.js';
import { openPanel, closePanel, isWide } from './state.js';

// The parts of the project that are edited here, each with one edit button.
// room: the element of its chat room (<projectId>-<room>), the same as the
// field editor's (client/templates/modals/project/edit_html)
const ITEMS = [{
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
export const itemOfField = name => ITEMS.find(item => item.fields.some(field => field.name === name));

const selected = new ReactiveVar(null);
// What the user asked for while there were unsaved changes (the prompt)
const next = new ReactiveVar(null);
// The open form (its template instance)
let open = null;

setPageItems({
    room: function() {
        const item = selected.get();
        const projectId = currentProjectId();
        return item && projectId ? projectId + '-' + item.room : null;
    },
    title: function(room) {
        const item = ITEMS.find(entry => entry.room === room);
        return item ? i18n.__(item.label) : null;
    }
});

const isDirty = () => !!open && Object.keys(open.form.changes()).length > 0;
const focus = selector => Tracker.afterFlush(function() {
    const element = document.querySelector(selector);
    if (element) element.focus();
});
const show = function(item) {
    next.set(null);
    selected.set(item);
    // Not the field: being in it says "X is editing this now" to the others
    focus('#omp-shell-form-title');
};

export const select = function(item) {
    openPanel('details');
    if (selected.get() !== item && isDirty()) {
        next.set(item);
        focus('.omp-shell-ask-save');
    } else {
        show(item);
    }
};
// Another project: nothing selected
export const clearSelection = function() {
    next.set(null);
    selected.set(null);
};

// The form is done (saved or cancelled): the drawer or the sheet closes, as
// the modal did, and the focus goes back to the edit button
const done = function() {
    const item = selected.get();
    clearSelection();
    closePanel();
    if (isWide()) focus('[data-edit-field="' + item.fields[0].name + '"]');
};

const notify = function(type, text) {
    const notice = new PNotify({
        type: type,
        text: text,
        icon: 'fa fa-cubes',
        addclass: 'pnotify stack-topright',
        buttons: { closer: true, sticker: false }
    });
    notice.get().click(() => notice.remove());
};

// Saves the changed fields; then() only if everything is saved. A conflict
// (or a deleted project) stays in the form, with formSession's choice
const save = function(instance, then) {
    if (instance.saving) return;
    instance.saving = true;
    instance.form.save().then(function(result) {
        instance.saving = false;
        if (result.status === 'ok') notify('success', i18n.__('shell_saved'));
        if (instance.view.isDestroyed) return;
        if (result.status === 'ok' || result.status === 'unchanged') {
            then();
        } else {
            next.set(null);
            focus('.omp-form-notice button');
        }
    }, function() {
        instance.saving = false;
        next.set(null);
        notify('error', i18n.__('shell_save_error'));
    });
};

Template.ShellDetails.helpers({
    // As a list: another item is another form
    selection: () => selected.get() ? [selected.get()] : []
});

Template.ShellForm.helpers({
    asking: () => !!next.get(),
    nextName: () => next.get() ? i18n.__(next.get().label) : '',
    discussLabel: function() {
        return i18n.__('shell_discuss', { name: i18n.__(this.item.label) });
    }
});

Template.ShellForm.events({
    'submit form': function(event, instance) {
        event.preventDefault();
        if (!next.get()) save(instance, done);
    },
    'click .omp-shell-cancel': () => done(),
    // (Stay may have been pressed while it was saving)
    'click .omp-shell-ask-save': (event, instance) => save(instance, () => next.get() && show(next.get())),
    'click .omp-shell-ask-discard': () => show(next.get()),
    'click .omp-shell-ask-stay': function(event, instance) {
        next.set(null);
        focus('.omp-shell-form [data-field="' + Object.keys(instance.form.changes())[0] + '"]');
    }
});

Template.ShellForm.onRendered(function() {
    const projectId = currentProjectId();
    this.form = formSession(this, {
        projectId: projectId,
        read: () => Projects.findOne({ '_id': projectId }),
        root: () => this.find('form'),
        changedBy: function() {
            const project = Projects.findOne({ '_id': projectId }, { fields: { lastUpdatedBy: 1 } });
            return project && project.lastUpdatedBy;
        }
    });
    open = this;
});
Template.ShellForm.onDestroyed(function() {
    if (open === this) open = null;
});
