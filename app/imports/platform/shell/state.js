// The shell's state: the view shown, and the panel (its tab, and whether it
// is open where it is a drawer or a sheet).
import { ReactiveVar } from 'meteor/reactive-var';
import { projectPage } from '/client/product.js';
import { projectTabs } from '/client/templates/projects/viz/project_page.js';
import { setShellDock } from '/client/lib/chat_dock.js';

// The same width as in shell.css: from here up the panel is a column, always
// open
const WIDE = window.matchMedia('(min-width: 1280px)');
const wide = new ReactiveVar(WIDE.matches);
WIDE.addEventListener('change', event => wide.set(event.matches));
export const isWide = () => wide.get();

// ---------------- the views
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
export const openPanel = function(id) {
    if (id) tab.set(id);
    open.set(true);
};
export const closePanel = () => open.set(false);

// The Chat tab shows the page's chat dock (client/lib/chat_dock.js), which
// stays mounted: hidden, it is off the screen, so that its messages are not
// marked as read
setShellDock({ visible: () => tab.get() === 'chat' && (wide.get() || open.get()) });
