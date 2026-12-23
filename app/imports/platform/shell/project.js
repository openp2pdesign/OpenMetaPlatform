// The project page in the shell. What it shares with the page without it is
// in client/templates/projects/viz/project_page.js.
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { Tracker } from 'meteor/tracker';
import { projectPage } from '/client/product.js';
import { openProjectPage } from '/client/templates/projects/viz/project_page.js';
import { currentProject, currentProjectId, setCurrentProject } from '/client/lib/current_project.js';
import { views, activeView, showView, openFirstView, TABS, panelTab, panelOpen, openPanel, closePanel, chatShown, isWide } from './state.js';

// The bottom bar has five places: the first views, "More" for the others (if
// they don't all fit), and the panel
const BAR = 4;
const barViews = views.length <= BAR ? views : views.slice(0, BAR - 1);
const moreViews = views.slice(barViews.length);

Template.ShellProject.onCreated(function() {
    this.moreOpen = new ReactiveVar(false);
    openProjectPage(this);
    // Another project: its first view, the panel closed
    this.autorun(function() {
        currentProjectId();
        Tracker.nonreactive(function() {
            openFirstView();
            closePanel();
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
    chatShown: () => chatShown(),
    isTab: id => panelTab() === id,
    isChat: id => id === 'chat'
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
    'click .omp-shell-close, click .omp-shell-backdrop': () => closePanel(),
    'click button.omp-discuss-button': function(event, instance) {
        openPanel('chat');
        // A drawer or a sheet takes the focus by itself (onRendered)
        if (isWide()) instance.find('[data-panel-tab=chat]').focus();
    },
    // A field of the project: the platform's field editor
    'click [data-edit-field]': function(event) {
        const field = event.currentTarget.getAttribute('data-edit-field');
        Modal.show('EditHtml', () => ({ project: currentProjectId(), field: field, mode: 'edit' }));
    }
});
// The product's events on the project page
Template.ShellProject.events(projectPage.events);

Template.ShellProject.onRendered(function() {
    const instance = this;
    // The drawer or sheet takes the focus when it opens, and gives it back
    let opener = null;
    instance.autorun(function(computation) {
        const isOpen = panelOpen();
        if (computation.firstRun) return;
        if (isOpen) opener = document.activeElement;
        Tracker.afterFlush(function() {
            const target = isOpen ? instance.find('#omp-shell-panel [aria-selected="true"]') : opener;
            if (target && target.isConnected) target.focus({ preventScroll: true });
        });
    });
    // Escape closes it, unless a modal is open; the "More" menu closes with
    // Escape or a click elsewhere
    const onKey = function(event) {
        if (event.key !== 'Escape' || document.querySelector('.modal.show')) return;
        if (instance.moreOpen.get()) instance.moreOpen.set(false); else closePanel();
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
