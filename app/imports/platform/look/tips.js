// The tooltips of the new look: data-tip="..." on what has only an icon, an
// initial or a short date. Bootstrap's own, with the mouse and with the
// keyboard (what is not a button needs tabindex="0", once for a group; without
// it, as on a date, a screen reader needs the text in the page). Not title="...": the
// browser shows it to the mouse only. A button has its aria-label too.
import { Meteor } from 'meteor/meteor';
// The same file as client/lib/bootstrap.js
import { Tooltip } from 'bootstrap/dist/js/bootstrap.js';

const PRESSED = 'button, a, summary';
let shown = [];
const hide = which => shown.filter(which).forEach(function(element) {
    // Gone from the page: its tooltip would stay
    const tip = Tooltip.getInstance(element);
    if (tip) tip[element.isConnected ? 'hide' : 'dispose']();
    shown = shown.filter(other => other !== element);
});

Meteor.startup(function() {
    new Tooltip(document.body, {
        selector: '[data-tip]',
        title: function(element) {
            return (element || this).getAttribute('data-tip') || '';
        },
        trigger: 'hover focus',
        customClass: 'omp-tip'
    });
    document.addEventListener('shown.bs.tooltip', event => event.target.matches('[data-tip]') && shown.push(event.target));
    // What is pressed has said what it does; Escape closes any
    document.addEventListener('click', event => hide(element => element.matches(PRESSED) && element.contains(event.target)));
    document.addEventListener('keydown', event => event.key === 'Escape' && hide(() => true));
    document.addEventListener('mouseover', () => hide(element => !element.isConnected));
});
