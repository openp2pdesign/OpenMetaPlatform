// The groups of the project page's sidebar. A group shows the views of one or
// more parts of the platform; a part can have views in more than one group.
// Today there is one part, the product in the slot, and it is in "Design".
// No imports: also for scripts, without the app.
//
// name, text: i18n keys; icon: a Tabler icon (imports/platform/icons/). The
// colours and the grid of a group are in imports/platform/look/look.css
// (.omp-group-<id>).
export const VIEW_GROUPS = [
    { id: 'design', name: 'group_design', text: 'group_design_text', icon: 'ti ti-cube' },
    { id: 'meta-design', name: 'group_meta_design', text: 'group_meta_design_text', icon: 'ti ti-route' },
    { id: 'ontological-design', name: 'group_ontological_design', text: 'group_ontological_design_text', icon: 'ti ti-eye' }
];

// The groups that have views, in the order above, each with its views:
//   viewGroups([{ group: 'design', views: [...] }, { group: 'meta-design', views: [...] }, ...])
// The views of a group are in the order of the list.
export const viewGroups = function(parts) {
    parts.forEach(function(part) {
        if (!VIEW_GROUPS.some(group => group.id === part.group)) {
            throw new Error('Unknown group of views: ' + JSON.stringify(part.group) + ' (lib/view_groups.js has: ' + VIEW_GROUPS.map(group => group.id).join(', ') + ')');
        }
    });
    return VIEW_GROUPS.map(group => Object.assign({
        views: parts.filter(part => part.group === group.id).flatMap(part => part.views)
    }, group)).filter(group => group.views.length);
};
