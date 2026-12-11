// The form rules (platform 0.4, docs/platform/REALTIME.md 5.5 and 10.4), as
// one helper for every form that edits a project's fields or one item:
//
//   const form = formSession(templateInstance, {
//       projectId: () => id,
//       kind: 'activities',            // an item kind (defineProduct's items); omit for the project's own fields
//       itemId: () => id,              // the item (omit for the project's own fields)
//       read: () => doc,               // reactive: the item, or the project, as it is now (undefined: deleted)
//       root: () => element,           // where the [data-field] inputs are (default: the template's first element)
//       changedBy: () => username,     // optional: who to name when a field changes under the user
//       widgets: { field: { element, get, set, subscribe } },  // optional: fields that are not inputs (see below)
//       save: changes => Promise       // optional: saves instead of updateItem / updateProjectFields
//   });
//   form.save()  -> Promise of the operation's result ({ status: 'ok' | 'conflict' | 'not-found' | 'unchanged' })
//   form.changes()   { field: { from, to } } for the fields the user changed
//   form.deleted()   reactive: true once the item is gone
//
// Call it in onRendered. Each input, textarea or select with data-field="<field>"
// (a dotted path for a nested field: 'time.start') is one field; an input
// with type="number" or data-field-type="number" gives a number (empty: null).
// A select made into a select2 is followed too (its changes, its focus; the
// markers and notices go after its visible box). A field that is not an
// input (a date picker) is a widget: { element (the field's element, with
// data-field), get() (its value), set(value), subscribe(onChange) }.
// options.save(changes) replaces the save (e.g. a product's method that does
// more, such as moving the item or geocoding): it must return a promise of
// the same kind of result ({ status, applied, conflicts }). The helper:
// - copies the values into the inputs when the form opens (the template must
//   NOT bind value= to reactive data);
// - never overwrites what the user is typing: a field is "being edited" when
//   it has the focus or its value differs from the value it started from;
// - updates the fields NOT being edited live, when someone else saves them;
// - when someone else saves a field being edited, shows their value under it
//   with a choice ("Use theirs" / "Keep mine");
// - saves only the changed fields, each with the value it started from
//   (updateItem / updateProjectFields: the per-field check), and shows a
//   conflict with both values and a choice ("Save mine instead" / "Take
//   theirs"); a deleted item disables the [data-form-save] buttons;
// - tells the others which field the user is in (presence: at most one per
//   form, the field focused or the widget clicked; none once the user leaves
//   it, even if it was changed), and outlines the fields others are in.
import { Meteor } from 'meteor/meteor';
import { Tracker } from 'meteor/tracker';
import { ReactiveVar } from 'meteor/reactive-var';
import { Random } from 'meteor/random';
import { EJSON } from 'meteor/ejson';
import { i18n } from 'meteor/universe:i18n';
import { setEditing, presenceMarkers, fieldAnchor } from './presence.js';

const isEmpty = value => value === null || value === undefined || value === '';
export const sameValue = function(a, b) {
    if (isEmpty(a) && isEmpty(b)) return true;
    return EJSON.equals(a, b);
};

const getPath = function(doc, path) {
    return String(path).split('.').reduce((value, key) => (value === null || value === undefined) ? undefined : value[key], doc);
};

const jq = () => window.jQuery;
const isNumber = element => element.type === 'number' || element.getAttribute('data-field-type') === 'number';
const inputValue = function(element) {
    if (element.type === 'checkbox') return element.checked;
    if (isNumber(element)) return element.value === '' ? null : Number(element.value);
    return element.value;
};
const setInputValue = function(element, value) {
    if (element.type === 'checkbox') {
        element.checked = !!value;
    } else {
        element.value = isEmpty(value) ? '' : value;
    }
    // A select2 shows the new value
    if (element.tagName === 'SELECT' && jq() && jq()(element).data('select2')) {
        jq()(element).trigger('change.select2');
    }
};

// The text shown for a value in a notice
const shown = function(value) {
    if (isEmpty(value)) return i18n.__('form_empty_value');
    return typeof value === 'string' ? value : EJSON.stringify(value);
};

const button = function(text, className, onClick) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'btn btn-sm ' + className;
    element.textContent = text;
    element.addEventListener('click', function(event) {
        event.preventDefault();
        onClick();
    });
    return element;
};

export const formSession = function(instance, options) {
    const fn = value => typeof value === 'function' ? value : () => value;
    const projectIdOf = fn(options.projectId);
    const itemIdOf = fn(options.itemId || null);
    const kind = options.kind || null;
    const rootOf = options.root || (() => instance.firstNode && instance.firstNode.nodeType === 1 ? instance.firstNode : instance.find('*'));
    const changedBy = options.changedBy || (() => undefined);
    const key = Random.id();
    const deleted = new ReactiveVar(false);
    // field -> { element, start, notice: { kind: 'remote' | 'conflict', ... } | null }
    const fields = new Map();
    let focused = null;
    let lastDoc = undefined;
    let seen = false;

    const root = rootOf();
    if (!root) throw new Error('formSession: the form has no element');

    // The notice under a field (created at once, so that it stays after
    // the presence labels, which are inserted right after the input)
    const noticeOf = function(state) {
        if (!state.noticeElement) {
            state.noticeElement = document.createElement('div');
            state.noticeElement.className = 'omp-form-notice';
            state.noticeElement.setAttribute('aria-live', 'polite');
            fieldAnchor(state.element).insertAdjacentElement('afterend', state.noticeElement);
        }
        return state.noticeElement;
    };
    const renderNotice = function(field) {
        const state = fields.get(field);
        const box = noticeOf(state);
        box.textContent = '';
        const notice = state.notice;
        if (!notice) {
            box.classList.add('d-none');
            return;
        }
        box.classList.remove('d-none');
        const alert = document.createElement('div');
        alert.className = 'alert alert-warning py-1 px-2 mb-0 mt-1 small';
        alert.setAttribute('role', 'alert');
        const text = document.createElement('div');
        const theirs = document.createElement('strong');
        theirs.className = 'omp-form-theirs';
        theirs.textContent = shown(notice.theirs);
        if (notice.kind === 'conflict') {
            text.append(i18n.__('form_conflict', { user_name: notice.by || i18n.__('form_someone') }) + ' ', theirs);
            const mine = document.createElement('div');
            const mineValue = document.createElement('strong');
            mineValue.className = 'omp-form-mine';
            mineValue.textContent = shown(notice.mine);
            mine.append(i18n.__('form_yours') + ' ', mineValue);
            alert.append(text, mine);
            const actions = document.createElement('div');
            actions.className = 'mt-1 d-flex gap-1';
            actions.append(
                button(i18n.__('form_save_mine'), 'btn-warning omp-form-save-mine', function() {
                    state.start = notice.theirs;
                    state.set(notice.mine);
                    state.notice = null;
                    renderNotice(field);
                    session.save();
                }),
                button(i18n.__('form_take_theirs'), 'btn-outline-secondary omp-form-take-theirs', function() {
                    takeTheirs(field, notice.theirs);
                })
            );
            alert.append(actions);
        } else {
            text.append(i18n.__('form_changed_meanwhile', { user_name: notice.by || i18n.__('form_someone') }) + ' ', theirs);
            alert.append(text);
            const actions = document.createElement('div');
            actions.className = 'mt-1 d-flex gap-1';
            actions.append(
                button(i18n.__('form_use_theirs'), 'btn-outline-secondary omp-form-use-theirs', function() {
                    takeTheirs(field, notice.theirs);
                }),
                button(i18n.__('form_keep_mine'), 'btn-outline-secondary omp-form-keep-mine', function() {
                    // Saving will now replace their value, knowingly
                    state.start = notice.theirs;
                    state.notice = null;
                    renderNotice(field);
                    report();
                })
            );
            alert.append(actions);
        }
        box.append(alert);
    };
    const takeTheirs = function(field, value) {
        const state = fields.get(field);
        state.start = value;
        state.set(value);
        state.notice = null;
        renderNotice(field);
        report();
    };

    const isDirty = state => !sameValue(state.get(), state.start);
    const isBeingEdited = (field, state) => focused === field || isDirty(state);

    // Presence: the one field the user is in (focused, or a widget clicked),
    // if any. A field changed and not saved is not reported once the user
    // leaves it (the rule of 11 December 2026: one active field per form)
    const report = function() {
        const entries = focused && fields.has(focused) ? [{ itemId: itemIdOf(), field: focused }] : [];
        setEditing(key, deleted.get() ? [] : entries);
    };

    // Compares the stored values with the form (doc: the item as it is now)
    const refresh = function(doc) {
        if (!doc) return;
        fields.forEach(function(state, field) {
            const remote = getPath(doc, field);
            if (sameValue(remote, state.start)) {
                if (state.notice && state.notice.kind === 'remote') {
                    state.notice = null;
                    renderNotice(field);
                }
                return;
            }
            if (sameValue(remote, state.get())) {
                // They saved what the user has: nothing to choose
                state.start = remote;
                state.notice = null;
            } else if (!isBeingEdited(field, state)) {
                // Not being edited: follow the others live
                state.set(remote);
                state.start = remote;
                state.notice = null;
            } else if (!state.notice || !sameValue(state.notice.theirs, remote)) {
                state.notice = { kind: 'remote', theirs: remote, by: changedBy() };
            }
            renderNotice(field);
        });
        report();
    };

    // The fields, with the values of the form's opening
    const initial = Tracker.nonreactive(() => options.read());
    const widgets = options.widgets || {};
    const unsubscribe = [];
    const addField = function(field, element, get, set) {
        const start = initial ? getPath(initial, field) : undefined;
        set(start);
        fields.set(field, { element: element, get: get, set: set, start: start, notice: null });
        noticeOf(fields.get(field)).classList.add('d-none');
    };
    root.querySelectorAll('[data-field]').forEach(function(element) {
        const field = element.getAttribute('data-field');
        if (widgets[field]) return;
        if (!/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)) return;
        addField(field, element, () => inputValue(element), value => setInputValue(element, value));
    });
    Object.keys(widgets).forEach(function(field) {
        const widget = widgets[field];
        addField(field, widget.element, widget.get, widget.set);
        if (widget.subscribe) {
            const stop = widget.subscribe(() => onInput());
            if (typeof stop === 'function') unsubscribe.push(stop);
        }
    });
    if (initial) {
        seen = true;
        lastDoc = initial;
    }

    // Focus and typing. The field of an element: the [data-field] it is in
    // (a widget's parts), or the select a select2 box shows
    const fieldOf = function(element) {
        if (!element || !element.closest) return null;
        const box = element.closest('.select2-container');
        const owner = box ? box.previousElementSibling : element.closest('[data-field]');
        const field = owner && owner.getAttribute && owner.getAttribute('data-field');
        return field && fields.has(field) ? field : null;
    };
    // The field the user is in: the one focused, or a widget clicked (a date
    // picker has nothing to focus). It changes when the focus or a click
    // goes elsewhere, inside the form or not (another form, the page, the
    // chat), and when the window loses the focus (another tab or window).
    // Being in the open dropdown of a select2 (outside the form, or inside it
    // with a dropdownParent) is being in its field.
    const inOpenDropdown = function(element) {
        return !!(element && element.closest && element.closest('.select2-dropdown') && focused &&
            fieldAnchor(fields.get(focused).element).classList.contains('select2-container--open'));
    };
    const setFocused = function(field) {
        if (field === focused) return;
        focused = field;
        report();
        // A field left unchanged follows the others again
        Meteor.defer(() => refresh(lastDoc));
    };
    const onFocusIn = function(event) {
        const target = event.target;
        if (inOpenDropdown(target)) {
            // The dropdown of the select2 the user is in (in the form or not:
            // a product may give it a dropdownParent)
        } else if (target && target.nodeType === 1 && root.contains(target)) {
            setFocused(fieldOf(target));
        } else if (target && target.contains && target.contains(root)) {
            // An element around the form (the modal, after a click on
            // something that can't take the focus): onPointerDown decided
        } else {
            setFocused(null);
        }
    };
    const onFocusOut = function(event) {
        // The focus goes nowhere (the window lost it, the element went):
        // otherwise onFocusIn says where it went
        if (!event.relatedTarget && fieldOf(event.target) === focused) setFocused(null);
    };
    const onPointerDown = function(event) {
        const target = event.target;
        if (inOpenDropdown(target)) return;
        setFocused(target && target.nodeType === 1 && root.contains(target) ? fieldOf(target) : null);
    };
    const onWindowBlur = function() {
        setFocused(null);
    };
    const onInput = function() {
        report();
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', onWindowBlur);
    root.addEventListener('focusout', onFocusOut);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onInput);
    // select2 triggers its changes with jQuery, which native listeners don't see
    if (jq()) jq()(root).on('change.formSession', onInput);

    // Deleted: the Save buttons are disabled, and a banner says so
    let banner = null;
    instance.autorun(function() {
        const gone = deleted.get();
        root.querySelectorAll('[data-form-save]').forEach(function(element) {
            element.disabled = gone;
        });
        if (gone && !banner) {
            banner = document.createElement('div');
            banner.className = 'alert alert-danger py-1 px-2 small omp-form-deleted';
            banner.setAttribute('role', 'alert');
            banner.textContent = i18n.__('form_deleted');
            root.insertAdjacentElement('afterbegin', banner);
        }
        Tracker.nonreactive(report);
    });

    // The live values
    instance.autorun(function() {
        const doc = options.read();
        Tracker.nonreactive(function() {
            if (!doc) {
                if (seen) deleted.set(true);
                return;
            }
            seen = true;
            lastDoc = doc;
            deleted.set(false);
            refresh(doc);
        });
    });

    // The others' markers on these fields
    presenceMarkers(instance, { itemId: itemIdOf, root: () => root });

    instance.view.onViewDestroyed(function() {
        setEditing(key, []);
        document.removeEventListener('focusin', onFocusIn);
        document.removeEventListener('pointerdown', onPointerDown, true);
        window.removeEventListener('blur', onWindowBlur);
        root.removeEventListener('focusout', onFocusOut);
        root.removeEventListener('input', onInput);
        root.removeEventListener('change', onInput);
        if (jq()) jq()(root).off('change.formSession');
        unsubscribe.forEach(stop => stop());
    });

    const session = {
        deleted: () => deleted.get(),
        changes: function() {
            const changes = {};
            fields.forEach(function(state, field) {
                if (isDirty(state)) {
                    changes[field] = { from: isEmpty(state.start) ? null : state.start, to: state.get() };
                }
            });
            return changes;
        },
        save: function() {
            const changes = session.changes();
            if (!Object.keys(changes).length) {
                return Promise.resolve({ status: 'unchanged' });
            }
            const projectId = projectIdOf();
            const call = options.save ? Promise.resolve(options.save(changes)) : kind ?
                Meteor.callAsync('updateItem', projectId, kind, itemIdOf(), changes) :
                Meteor.callAsync('updateProjectFields', projectId, changes);
            return call.then(function(result) {
                const applied = result.status === 'ok' ? Object.keys(changes) : (result.applied || []);
                applied.forEach(function(field) {
                    const state = fields.get(field);
                    if (state) {
                        state.start = changes[field].to;
                        state.notice = null;
                        renderNotice(field);
                    }
                });
                if (result.status === 'conflict') {
                    Object.keys(result.conflicts || {}).forEach(function(field) {
                        const conflict = result.conflicts[field];
                        const state = fields.get(field);
                        if (!state) return;
                        state.notice = { kind: 'conflict', theirs: conflict.current, mine: changes[field].to, by: conflict.by };
                        renderNotice(field);
                    });
                } else if (result.status === 'not-found') {
                    deleted.set(true);
                }
                report();
                return result;
            });
        }
    };
    report();
    return session;
};
