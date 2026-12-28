// What the project page needs whatever its layout (viz.js, and the shell's
// project.js in imports/platform/shell/): its views, and what runs while it is
// open.
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { platformTabs } from '../../../../lib/project_views.js';
import { projectPage } from '../../../product.js';
import { setCurrentProject } from '../../../lib/current_project.js';
import { trackPresence } from '../../../lib/presence.js';

// The platform's own tabs (lib/project_views.js) and the product's
// (projectPage.tabs), in the order of their `order`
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
