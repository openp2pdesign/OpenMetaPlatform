// The project page in the shell. What it shares with the page without it is
// in client/templates/projects/viz/project_page.js.
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { Tracker } from 'meteor/tracker';
import { projectPage } from '/client/product.js';
import { openProjectPage } from '/client/templates/projects/viz/project_page.js';
import { currentProject, currentProjectId, setCurrentProject } from '/client/lib/current_project.js';
import { dockState } from '/client/lib/chat_dock.js';
import { itemOfField, productItem, newItem, select, clearSelection, unsavedChanges, asking, stay } from './details.js';
import { panelLabel } from './layout.js';
import { views, activeView, showView, openFirstView, TABS, panelTab, panelOpen, sheetOpen, panelOpener, openPanel, closePanel, chatShown, isWide } from './state.js';

// The bottom bar has five places: the first views, "More" for the others (if
// they don't all fit), and the panel
const BAR = 4;
const barViews = views.length <= BAR ? views : views.slice(0, BAR - 1);
const moreViews = views.slice(barViews.length);

// The panel closed by hand (what is typed stays; a question about it doesn't)
const dismiss = function() {
    stay();
    closePanel();
};

Template.ShellProject.onCreated(function() {
    this.moreOpen = new ReactiveVar(false);
    openProjectPage(this);
    // Another project: its first view, the panel closed, nothing selected
    this.autorun(function() {
        currentProjectId();
        Tracker.nonreactive(function() {
            openFirstView();
            closePanel();
            clearSelection();
        });
    });
});

Template.ShellProject.helpers({
    project: () => currentProject(),
    views: () => views,
    viewId: () => activeView().id,
    viewTemplate: () => activeView().template,
    barViews: () => barViews,
    moreViews: () => moreViews,
    moreActive: () => moreViews.includes(activeView()),
    moreOpen: () => Template.instance().moreOpen.get(),
    moreExpanded: () => String(Template.instance().moreOpen.get()),
    panelTabs: () => TABS,
    panelOpen: () => panelOpen(),
    // On a phone the panel is a dialog, and what is behind it inert (null: no
    // attribute)
    dialog: () => sheetOpen() ? 'dialog' : null,
    behind: () => sheetOpen() ? 'true' : null,
    chatShown: () => chatShown(),
    isTab: id => panelTab() === id,
    isChat: id => id === 'chat',
    unsaved: () => unsavedChanges(),
    // On the Details tab, while another one is open
    hiddenUnsaved: id => id === 'details' && panelTab() !== id && unsavedChanges(),
    panelLabel: () => panelLabel()
});

Template.ShellViewLink.helpers({
    active: function() {
        return activeView().id === this.view.id;
    },
    current: function() {
        return activeView().id === this.view.id ? 'page' : null;
    }
});

Template.ShellProject.events({
    'click .omp-shell-view': function(event, instance) {
        // Ctrl, Cmd or Shift: the browser opens it in another tab or window
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        showView(event.currentTarget.getAttribute('data-view'));
        instance.moreOpen.set(false);
        instance.find('.omp-shell-main').scrollTop = 0;
    },
    'click .omp-shell-more': function(event, instance) {
        instance.moreOpen.set(!instance.moreOpen.get());
    },
    'click [data-panel-tab]': function(event) {
        openPanel(event.currentTarget.getAttribute('data-panel-tab'));
    },
    'click .omp-shell-panel-button': () => openPanel(),
    'click .omp-shell-close, click .omp-shell-backdrop': () => dismiss(),
    'click button.omp-discuss-button': function(event, instance) {
        // The form's button: what is selected; the others: the whole project
        dockState.showTab(event.currentTarget.getAttribute('data-discuss') === 'item' ? 'item' : 'project');
        openPanel('chat');
        // A drawer or a sheet takes the focus by itself (onRendered)
        if (isWide()) instance.find('[data-panel-tab=chat]').focus();
    },
    // The project's title, version and description: in the Details tab; any
    // other field (a product's): the platform's field editor, a modal
    'click [data-edit-field]': function(event) {
        const field = event.currentTarget.getAttribute('data-edit-field');
        const item = itemOfField(field);
        if (item) select(item);
        else Modal.show('EditHtml', () => ({ project: currentProjectId(), field: field, mode: 'edit' }));
    },
    // The product's items, in the Details tab too (projectPage.itemForms)
    'click [data-edit-item]': function(event) {
        const button = event.currentTarget;
        select(productItem(button.getAttribute('data-edit-item'), button.getAttribute('data-item-id')));
    },
    'click [data-add-item]': event => select(newItem(event.currentTarget.getAttribute('data-add-item')))
});
// The product's events on the project page
Template.ShellProject.events(projectPage.events);

Template.ShellProject.onRendered(function() {
    const instance = this;
    // The drawer or sheet takes the focus when it opens, and gives it back
    instance.autorun(function(computation) {
        const isOpen = panelOpen();
        if (computation.firstRun) return;
        Tracker.afterFlush(function() {
            // (unless something in it has it already: the form just opened)
            if (isOpen && instance.find('#omp-shell-panel').contains(document.activeElement)) return;
            const target = isOpen ? instance.find('#omp-shell-panel [aria-selected="true"]') : panelOpener();
            if (target && target.isConnected) target.focus({ preventScroll: true });
            else if (!isOpen) instance.find('.omp-shell-main').focus({ preventScroll: true });
        });
    });
    // Escape closes it, unless a modal is open; first a question in it, as
    // Stay. The "More" menu closes with Escape or a click elsewhere. In the
    // sheet, Tab goes round: it doesn't leave the dialog
    const onKey = function(event) {
        if (event.isComposing || document.querySelector('.modal.show')) return;
        if (event.key === 'Tab' && sheetOpen()) keepFocus(event);
        if (event.key !== 'Escape') return;
        if (instance.moreOpen.get()) instance.moreOpen.set(false);
        else if (asking()) {
            const button = instance.find('.omp-shell-ask-stay');
            if (button) button.click(); else stay();
        } else closePanel();
    };
    const keepFocus = function(event) {
        const panel = instance.find('#omp-shell-panel');
        const stops = [...panel.querySelectorAll('a[href], button, input, textarea, select, [tabindex="0"]')]
            .filter(element => !element.disabled && element.getClientRects().length);
        const at = document.activeElement;
        const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
        if (panel.contains(at) && at !== panel && at !== edge) return;
        event.preventDefault();
        (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    };
    const onClick = function(event) {
        if (!event.target.closest('.omp-shell-more')) instance.moreOpen.set(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    instance.view.onViewDestroyed(function() {
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('click', onClick);
    });
});

Template.ShellProject.onDestroyed(function() {
    setCurrentProject(undefined);
});
