// The shell's state: the view shown, in its section, and the panel (its tab,
// and whether it is open).
import { ReactiveVar } from 'meteor/reactive-var';
import { projectPage } from '/client/product.js';
import { overviewView, platformTabs, viewAddress } from '/lib/project_views.js';
import { viewGroups } from '/lib/view_groups.js';

// The same widths as in shell.css
const media = function(query) {
    const list = window.matchMedia(query);
    const matches = new ReactiveVar(list.matches);
    list.addEventListener('change', event => matches.set(event.matches));
    return matches;
};
// From here up the panel is a column, open unless the user closes it
const wide = media('(min-width: 1280px)');
export const isWide = () => wide.get();
// Below, a sheet: a dialog over the page
const phone = media('(max-width: 767.98px)');

// ---------------- the views
const byOrder = tabs => [...tabs].sort((a, b) => a.order - b.order);
const asView = tab => Object.assign({ label: tab.title }, tab, { slug: viewAddress(tab) });
// The parts that give views to the project, each with its group in the
// sidebar (lib/view_groups.js). One today: the product, with the project's
// Overview before its views
const parts = [
    { group: 'design', views: [overviewView].concat(byOrder(projectPage.tabs)).map(asView) }
];
// The sidebar's sections: the groups, and last the platform's own views, about
// the whole project. { id, name, text, icon, class, views }; before, after and
// tabs: templates around the views, in the sidebar and in the phone's tabs
export const sections = viewGroups(parts).concat({
    id: 'open',
    name: 'section_open',
    icon: 'ti ti-lock-open',
    views: byOrder(platformTabs).map(asView),
    // (open_source.html)
    before: 'ShellOpenProject',
    after: 'ShellOpenPlatform',
    tabs: 'ShellOpenTabs'
}).map(section => Object.assign({ class: 'omp-group-' + section.id }, section));
export const views = sections.flatMap(section => section.views);

// A project opens on the product's first view (without any, the overview)
const firstOfProduct = byOrder(projectPage.tabs)[0];
const firstView = firstOfProduct ? firstOfProduct.id : overviewView.id;
const active = new ReactiveVar(firstView);
export const activeView = () => views.find(view => view.id === active.get());
const sectionOf = id => sections.find(section => section.views.some(view => view.id === id));
export const activeSection = () => sectionOf(active.get());
// The product's views are drawn over the group's grid, the platform's are not
export const onGrid = () => !!activeSection().text && active.get() !== overviewView.id;
// A section opens on the view that was open in it, or else on its first
const lastViews = {};
export const showSection = function(id) {
    const section = sections.find(entry => entry.id === id);
    if (section) showView(lastViews[id] || section.views[0].id);
};
// Folded in the sidebar, by id
const folded = new ReactiveVar({});
export const isFolded = id => !!folded.get()[id];
export const foldSection = id => folded.set(Object.assign({}, folded.get(), { [id]: !isFolded(id) }));

// The address says which view is open (?view=versions), for links and reloads.
// It is replaced, not pushed: the router would take a new address for a new
// page, and draw the project again
export const showView = function(id) {
    if (!views.some(view => view.id === id)) return;
    active.set(id);
    lastViews[sectionOf(id).id] = id;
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
    { id: 'details', label: 'shell_details', icon: 'ti ti-info-circle' },
    { id: 'chat', label: 'chat_button', icon: 'ti ti-message' }
];
const tab = new ReactiveVar('details');
const open = new ReactiveVar(false);
export const panelTab = () => tab.get();
// The column of a desktop, closed by the user
const columnClosed = new ReactiveVar(false);
export const panelFolded = () => wide.get() && columnClosed.get();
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
    if (wide.get()) columnClosed.set(false);
    if (!open.get()) opener = clicked || document.activeElement;
    open.set(true);
};
export const closePanel = () => open.set(false);
// The panel's own button closes the column too
export const foldPanel = () => columnClosed.set(true);

// Whether the Chat tab can be seen: only then is the chat in the page (chat.js)
export const chatShown = () => tab.get() === 'chat' && (wide.get() ? !columnClosed.get() : open.get());
