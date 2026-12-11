import { currentProjectId } from '../../../lib/current_project.js';
// Import Highlight.js
import 'highlight.js/styles/github.css';
import hljs from 'highlight.js';
// Import collections
import { ProjectVersions } from '../../../../lib/collections/project_versions.js';
import { Projects } from '../../../../lib/collections/projects.js';
/*****************************************************************************/
/* VizJson: Event Handlers */
/*****************************************************************************/
Template.VizJson.events({
});

/*****************************************************************************/
/* VizJson: Helpers */
/*****************************************************************************/
Template.VizJson.helpers({
    jsoncode: function() {
        var data = Projects.findOne({
            '_id': currentProjectId()
        });
        // The project and its versions (since platform 0.4 in their own
        // collection, ProjectVersions), as one document, as before
        if (data) {
            data.versions = ProjectVersions.find({
                'projectId': data._id
            }, {
                sort: { 'number': 1 }
            }).map(function(version) {
                // Without _id and projectId (minimongo can't observe a
                // cursor whose fields exclude _id)
                const { _id, projectId, ...entry } = version;
                return entry;
            });
        }
        return JSON.stringify(data, null, '\t');
    },
});

/*****************************************************************************/
/* VizJson: Lifecycle Hooks */
/*****************************************************************************/
Template.VizJson.onCreated(function () {
    // Access this specific project
    self.subscription = Meteor.subscribe('projects');
    this.subscribe('projectVersions', Tracker.nonreactive(currentProjectId));
});

Template.VizJson.onRendered(function () {
    // Highlight.js
    $("code").each(function(i, block) {
        hljs.highlightBlock(block);
    });
});

Template.VizJson.onDestroyed(function () {
});
