// The project page in the shell. What it shares with the page without it is
// in client/templates/projects/viz/project_page.js.
import { Template } from 'meteor/templating';
import { Tracker } from 'meteor/tracker';
import { projectPage } from '/client/product.js';
import { openProjectPage } from '/client/templates/projects/viz/project_page.js';
import { currentProject, currentProjectId, setCurrentProject, takeNewProject } from '/client/lib/current_project.js';
import { dockState } from '/client/lib/chat_dock.js';
import { itemOfField, productItem, newItem, select, editTitle, clearSelection, unsavedChanges, asking, stay } from './details.js';
import { panelLabel } from './layout.js';
import { sections, activeView, activeSection, onGrid, showView, showSection, isFolded, foldSection, openFirstView, TABS, panelTab, panelOpen, panelFolded, foldPanel, sheetOpen, panelOpener, openPanel, closePanel, chatShown, isWide } from './state.js';
import { newMessages } from './chat.js';
import { i18n } from 'meteor/universe:i18n';

// The panel closed by hand (what is typed stays; a question about it doesn't)
const dismiss = function() {
    stay();
    if (isWide()) {
        foldPanel();
        // What was pressed is gone: to what opens the panel again
        Tracker.afterFlush(() => document.querySelector('.omp-shell-rail [data-open-panel="' + panelTab() + '"]').focus());
    }
    closePanel();
};

Template.ShellProject.onCreated(function() {
    openProjectPage(this);
    // Another project: the view of its address, or its Overview, the panel closed, nothing selected
    this.autorun(function() {
        const projectId = currentProjectId();
        Tracker.nonreactive(function() {
            openFirstView();
            closePanel();
            clearSelection();
            if (takeNewProject(projectId)) editTitle();
        });
    });
});

Template.ShellProject.helpers({
    project: () => currentProject(),
    sections: () => sections,
    // (not "section" and "view": a helper hides an each's variable of the same name)
    openSection: () => activeSection(),
    isActive: section => activeSection().id === section.id,
    currentSection: section => activeSection().id === section.id ? 'true' : null,
    isFolded: section => isFolded(section.id),
    // In the rail a section is open while its view is
    expanded: section => String(isWide() ? !isFolded(section.id) : activeSection().id === section.id),
    grid: () => onGrid(),
    openView: () => activeView(),
    viewId: () => activeView().id,
    viewTemplate: () => activeView().template,
    panelTabs: () => TABS,
    panelOpen: () => panelOpen(),
    panelFolded: () => panelFolded(),
    column: () => isWide(),
    panelExpanded: () => String(panelOpen()),
    // The name of a tab's button in the narrow bar, with what its marks say
    tabLabel: tab => [i18n.__(tab.label)].concat(tab.id === 'details' && unsavedChanges() ? i18n.__('shell_unsaved_mark') : [],
        tab.id === 'chat' && newMessages() ? i18n.__('shell_new_messages') : []).join(': '),
    unsavedIn: id => id === 'details' && unsavedChanges(),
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
        instance.find('.omp-shell-main').scrollTop = 0;
    },
    // A section's name: it folds in the sidebar, it opens in the rail and in
    // the bottom bar
    'click [data-section]': function(event, instance) {
        const id = event.currentTarget.getAttribute('data-section');
        if (isWide()) {
            foldSection(id);
            return;
        }
        showSection(id);
        instance.find('.omp-shell-main').scrollTop = 0;
    },
    'click [data-open-panel]': function(event) {
        const id = event.currentTarget.getAttribute('data-open-panel');
        openPanel(id);
        if (isWide()) Tracker.afterFlush(() => document.querySelector('[data-panel-tab="' + id + '"]').focus());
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
    // Escape closes it, unless a modal or a menu is open; first a question in
    // it, as Stay. In the sheet, Tab goes round: it doesn't leave the dialog
    const onKey = function(event) {
        if (event.isComposing || document.querySelector('.modal.show, .omp-menu[open]')) return;
        if (event.key === 'Tab' && sheetOpen()) keepFocus(event);
        if (event.key !== 'Escape') return;
        if (asking()) {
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
    // (before the menus' own listener: it closes them)
    document.addEventListener('keydown', onKey, true);
    instance.view.onViewDestroyed(function() {
        document.removeEventListener('keydown', onKey, true);
    });
});

Template.ShellProject.onDestroyed(function() {
    setCurrentProject(undefined);
});
