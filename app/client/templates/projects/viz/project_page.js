// What the project page needs whatever its layout (viz.js, and the shell's
// project.js in imports/platform/shell/): its views, and what runs while it is
// open.
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { projectPage } from '../../../product.js';
import { setCurrentProject } from '../../../lib/current_project.js';
import { trackPresence } from '../../../lib/presence.js';

// The platform's own tabs; the product's come from projectPage.tabs. All of
// them are shown in the order of their `order`. title: an i18n key (the
// tab's tooltip); label: another, short, and help: another (the shell's
// sidebar and Details tab).
const platformTabs = [{
    id: 'view-discussions',
    title: 'tab_discussions',
    label: 'shell_view_discussions',
    // In the shell's tablet rail only, 72px wide (Spanish needs a shorter word)
    short: 'shell_view_discussions_short',
    help: 'shell_help_discussions',
    icon: 'fa fa-comments',
    template: 'Discussions',
    order: 30
}, {
    id: 'view-jsoncode',
    title: 'tab_json',
    label: 'shell_view_json',
    help: 'shell_help_json',
    icon: 'fa fa-database',
    template: 'VizJson',
    order: 60
}, {
    id: 'view-versions',
    title: 'tab_versions',
    label: 'shell_view_versions',
    help: 'shell_help_versions',
    icon: 'fa fa-history',
    template: 'VizVersions',
    order: 70
}];
export const projectTabs = platformTabs.concat(projectPage.tabs).sort(function(a, b) {
    return a.order - b.order;
});

// Call it in the page template's onCreated; its data is the project
export const openProjectPage = function(instance) {
    // Access settings
    Meteor.subscribe('settings');
    // Access this specific project
    Meteor.subscribe('projects');
    // The page's project, for currentProject() (also when the route changes
    // the data to another project)
    instance.autorun(function() {
        const data = Template.currentData();
        setCurrentProject(data && data._id);
    });
    // Who has the project open, and which fields they are editing
    // (client/lib/presence.js)
    trackPresence(instance);
    // The product's subscriptions for its parts of the page
    projectPage.subscriptions.forEach(function(name) {
        Meteor.subscribe(name);
    });
};
