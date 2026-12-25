// The on-screen keyboard of a phone or a tablet: it covers the bottom of the
// page without making it smaller, so the sheet's Save would be under it.
// While it is open, the panel is as high as what is left to see (shell.css,
// .omp-shell-keyboard), and the field stays in sight.
import { Template } from 'meteor/templating';
import { Tracker } from 'meteor/tracker';
import { panelOpen } from './state.js';

// How much of the page has to be covered: a keyboard, or only its bar above
// a hardware one, but not a rounding
const COVERED = 40;

Template.ShellProject.onRendered(function() {
    const instance = this;
    const view = window.visualViewport;
    if (!view) return;
    const page = document.documentElement;
    let on = false;
    const update = function() {
        const panel = instance.find('#omp-shell-panel');
        const element = document.activeElement;
        const typing = !!panel && panel.contains(element) && element.matches('input, textarea');
        const covered = page.clientHeight - view.height > COVERED && view.scale < 1.05;
        // Once on, until the keyboard has gone: a tap on Save takes the focus
        // from the field first, and nothing must move under the finger
        on = Tracker.nonreactive(panelOpen) && covered && (on || typing);
        page.classList.toggle('omp-shell-keyboard', on);
        if (!on) return;
        page.style.setProperty('--omp-shell-view-top', view.offsetTop + 'px');
        page.style.setProperty('--omp-shell-view-height', view.height + 'px');
        if (typing) element.scrollIntoView({ block: 'nearest' });
    };
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    document.addEventListener('focusin', update);
    instance.autorun(function() {
        panelOpen();
        Tracker.afterFlush(update);
    });
    instance.view.onViewDestroyed(function() {
        view.removeEventListener('resize', update);
        view.removeEventListener('scroll', update);
        document.removeEventListener('focusin', update);
        page.classList.remove('omp-shell-keyboard');
    });
});
