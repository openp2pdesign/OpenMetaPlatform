// The views of the project page: the platform's own, the address of each
// (?view=...), and the check that no two of them have the same id or address.
// No imports: also used by scripts/check-product.js, without the app.

// Only in the shell (imports/platform/shell/state.js), before the others.
// help: an i18n key, what the Details tab says in that view while nothing is
// selected (without it: what the edit and discuss buttons do)
export const overviewView = {
    id: 'view-overview',
    title: 'shell_overview',
    icon: 'ti ti-layout-dashboard',
    template: 'ShellOverview'
};

// The platform's own tabs; the products' come from projectPage.tabs. All of
// them are shown in the order of their `order`. title: an i18n key (the
// tab's tooltip); label: another, short, and help: another (the shell's
// sidebar and Details tab).
export const platformTabs = [{
    id: 'view-discussions',
    title: 'tab_discussions',
    label: 'shell_view_discussions',
    // In the shell's tablet rail only, 72px wide (Spanish needs a shorter word)
    short: 'shell_view_discussions_short',
    help: 'shell_help_discussions',
    icon: 'ti ti-message',
    template: 'Discussions',
    order: 30
}, {
    id: 'view-jsoncode',
    title: 'tab_json',
    label: 'shell_view_json',
    help: 'shell_help_json',
    icon: 'ti ti-database',
    template: 'VizJson',
    order: 60
}, {
    id: 'view-versions',
    title: 'tab_versions',
    label: 'shell_view_versions',
    help: 'shell_help_versions',
    icon: 'ti ti-history',
    template: 'VizVersions',
    order: 70
}];

// The view's name in the address, ?view=<name>: its slug, or else its id
// without `view-`
export const viewAddress = view => view.slug || view.id.replace(/^view-/, '');

// What is wrong with the views of a project, or null. They are in the same
// page and in the same address, whoever they come from, so each needs an id
// and an address of its own.
//   viewsProblem([{ from: 'the platform', views: [...] },
//                 { from: 'the product openmetadesign', views: [...] }, ...])
// One entry for each part that gives views to a project, as many as there are.
export const viewsProblem = function(parts) {
    const problems = [];
    const ids = new Map();
    const addresses = new Map();
    parts.forEach(function(part) {
        part.views.forEach(function(view) {
            const name = '"' + view.id + '" of ' + part.from;
            const address = viewAddress(view);
            if (ids.has(view.id)) {
                problems.push('two views have the id "' + view.id + '": of ' + ids.get(view.id) + ' and of ' + part.from);
            } else if (addresses.has(address)) {
                problems.push('two views have the address ?view=' + address + ': ' + addresses.get(address) + ' and ' + name + ' (give one of them another "slug")');
            }
            if (!ids.has(view.id)) ids.set(view.id, part.from);
            if (!addresses.has(address)) addresses.set(address, name);
        });
    });
    return problems.length ? problems.join('; ') : null;
};
