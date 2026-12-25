// Leaving the project while something typed is not saved: a link, the
// browser's Back button and signing out ask first (Save, Discard, Stay: the
// question of details.js); a reload, or closing the tab, gives the browser's
// own warning (Safari on the iPhone has none).
import { Template } from 'meteor/templating';
import { Tracker } from 'meteor/tracker';
import { currentProjectId } from '/client/lib/current_project.js';
import { isDirty, unsavedChanges, whenSaved } from './details.js';
import { activeView } from './state.js';

// go() now, or once the question is answered
export const leave = go => whenSaved('shell_unsaved_leave', go);

const pageUrl = () => Router.routes.projectsViz.path({ _id: currentProjectId() }, { query: 'view=' + activeView().slug });

// Back and Forward: the address has changed already, and the router calls this
// before it follows it (`this`: where to, which it lets us change). Back to
// the project's address, and for the router nothing happened. history.back()
// then goes where the user was going
Iron.Location.onPopState(function() {
    if (!currentProjectId() || !isDirty()) return;
    const url = pageUrl();
    if (new URL(url, window.location.href).pathname === window.location.pathname) return;
    window.history.pushState(null, '', url);
    Object.assign(this, Tracker.nonreactive(() => Iron.Location.get()));
    leave(() => window.history.back());
});

Template.ShellProject.onCreated(function() {
    const onClick = function(event) {
        const link = event.target.closest && event.target.closest('a[href]');
        // Another tab or window, another site (the browser's warning), a
        // link inside the page
        if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
            link.target || link.origin !== window.location.origin || link.pathname === window.location.pathname) return;
        if (!isDirty()) return;
        // The router leaves alone a click that is already prevented
        event.preventDefault();
        leave(() => Router.go(link.pathname + link.search + link.hash));
    };
    const onUnload = function(event) {
        if (!isDirty()) return;
        event.preventDefault();
        event.returnValue = true;
    };
    document.addEventListener('click', onClick, true);
    // Only while there is something to lose: with this listener a browser
    // does not keep the page for its Back button
    this.autorun(function() {
        window[unsavedChanges() ? 'addEventListener' : 'removeEventListener']('beforeunload', onUnload);
    });
    this.view.onViewDestroyed(function() {
        document.removeEventListener('click', onClick, true);
        window.removeEventListener('beforeunload', onUnload);
    });
});
