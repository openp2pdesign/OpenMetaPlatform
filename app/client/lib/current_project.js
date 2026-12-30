// The project of the current project page (client/templates/projects/viz),
// for the platform's templates and the product's (currentProject() and
// currentProjectId() in imports/platform/api.js). Reactive; undefined
// outside a project page.
import { ReactiveVar } from 'meteor/reactive-var';
import { Projects } from '/lib/collections/projects.js';

const currentId = new ReactiveVar(undefined);

// Called by the project page when its project changes, and with undefined
// when it is closed
export const setCurrentProject = function(projectId) {
    currentId.set(projectId || undefined);
};

// The id of the current page's project
export const currentProjectId = function() {
    return currentId.get();
};

// The project just made with "New project": its page opens on its Overview (the
// address says it) with the title ready to edit, once (shell/project.js)
let madeId = null;
export const setNewProject = projectId => { madeId = projectId; };
export const takeNewProject = function(projectId) {
    if (!projectId || projectId !== madeId) return false;
    madeId = null;
    return true;
};

// The id of the product's item selected in the shell's Details tab, or null
// (reactive; imports/platform/shell/details.js sets it)
const selectedId = new ReactiveVar(null);
export const setSelectedItemId = id => selectedId.set(id);
export const selectedItemId = () => selectedId.get();

// The current page's project document (reactive, like Projects.findOne)
export const currentProject = function() {
    const projectId = currentId.get();
    return projectId ? Projects.findOne({
        '_id': projectId
    }) : undefined;
};
