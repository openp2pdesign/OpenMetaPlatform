// The shell's state: the view shown, and the panel (its tab, and whether it
// is open where it is a drawer or a sheet).
import { ReactiveVar } from 'meteor/reactive-var';
import { projectPage } from '/client/product.js';
import { projectTabs } from '/client/templates/projects/viz/project_page.js';

// The same widths as in shell.css
const media = function(query) {
    const list = window.matchMedia(query);
    const matches = new ReactiveVar(list.matches);
    list.addEventListener('change', event => matches.set(event.matches));
    return matches;
};
// From here up the panel is a column, always open
const wide = media('(min-width: 1280px)');
export const isWide = () => wide.get();
// Below, a sheet: a dialog over the page
const phone = media('(max-width: 767.98px)');

// ---------------- the views
// help: an i18n key, what the Details tab says in that view while nothing is
// selected (without it: what the edit and discuss buttons do)
export const views = [{
    id: 'view-overview',
    title: 'shell_overview',
    icon: 'fa fa-list-alt',
    template: 'ShellOverview'
}].concat(projectTabs).map(tab => Object.assign({ label: tab.title }, tab, { slug: tab.id.replace(/^view-/, '') }));

// A project opens on the product's first view (without any, the overview)
const firstOfProduct = projectTabs.find(tab => projectPage.tabs.includes(tab));
const firstView = firstOfProduct ? firstOfProduct.id : 'view-overview';
const active = new ReactiveVar(firstView);
export const activeView = () => views.find(view => view.id === active.get());

// The address says which view is open (?view=versions), for links and reloads.
// It is replaced, not pushed: the router would take a new address for a new
// page, and draw the project again
export const showView = function(id) {
    if (!views.some(view => view.id === id)) return;
    active.set(id);
    const url = new URL(window.location.href);
    url.searchParams.set('view', activeView().slug);
    window.history.replaceState(window.history.state, '', url);
};
// When a project opens: the view of the address, or else the first
export const openFirstView = function() {
    const slug = new URLSearchParams(window.location.search).get('view');
    const asked = views.find(view => view.slug === slug);
    active.set(asked ? asked.id : firstView);
};

// ---------------- the panel
export const TABS = [
    { id: 'details', label: 'shell_details', icon: 'fa fa-info-circle' },
    { id: 'chat', label: 'chat_button', icon: 'fa fa-comments' },
    { id: 'pins', label: 'shell_pins', icon: 'fa fa-thumb-tack' }
];
const tab = new ReactiveVar('details');
const open = new ReactiveVar(false);
export const panelTab = () => tab.get();
// Open as a drawer or a sheet
export const panelOpen = () => !wide.get() && open.get();
// The sheet covers the page: nothing behind it can be used
export const sheetOpen = () => phone.get() && panelOpen();

// What opened the panel, to give the focus back to it: what is being clicked
// (with the keyboard too), since Safari doesn't focus a button one clicks; or
// else what has the focus
let opener = null;
let clicked = null;
document.addEventListener('click', function(event) {
    clicked = event.target.closest && event.target.closest('button, a, summary');
    setTimeout(() => { clicked = null; });
}, true);
export const panelOpener = () => opener;
export const openPanel = function(id) {
    if (id) tab.set(id);
    if (!open.get()) opener = clicked || document.activeElement;
    open.set(true);
};
export const closePanel = () => open.set(false);

// Whether the Chat tab can be seen: only then is the chat in the page (chat.js)
export const chatShown = () => tab.get() === 'chat' && (wide.get() || open.get());
