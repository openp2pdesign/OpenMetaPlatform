import { currentProjectId } from '../../../lib/current_project.js';
// Import Highlight.js
import 'highlight.js/styles/github.css';
import hljs from 'highlight.js';
import moment from 'moment';
import { ReactiveVar } from 'meteor/reactive-var';
// Import collections
import { ProjectVersions } from '../../../../lib/collections/project_versions.js';

// What a version shows: an editProject change, its deep-diff (as before
// 0.4); an item operation, the operation (lib/collections/project_versions.js)
const versionBody = function(version) {
    if (typeof version.diff === 'string') {
        return JSON.stringify(JSON.parse(version.diff), null, '\t');
    }
    const body = {};
    ['op', 'kind', 'itemId', 'parentId', 'fields', 'item', 'cascade', 'from', 'to', 'edits'].forEach(function(key) {
        if (version[key] !== undefined) body[key] = version[key];
    });
    return JSON.stringify(body, null, '\t');
};

/*****************************************************************************/
/* VizVersions: Helpers */
/*****************************************************************************/
Template.VizVersions.helpers({
    // The history as it was when the tab's data arrived (not reactive
    // afterwards, as before 0.4, when the page's copy of the project was read)
    versions: function() {
        return Template.instance().versions.get();
    },
});

/*****************************************************************************/
/* VizVersions: Lifecycle Hooks */
/*****************************************************************************/
Template.VizVersions.onCreated(function () {
    const instance = this;
    instance.versions = new ReactiveVar([]);
    const projectId = Tracker.nonreactive(currentProjectId);
    instance.subscribe('projectVersions', projectId, {
        onReady: function() {
            const list = ProjectVersions.find({ projectId: projectId }, { sort: { number: 1 } }).fetch();
            instance.versions.set(list.map(version => ({
                "id": version.id,
                "number": version.number,
                "updatedAtBy": version.updatedAtBy,
                "updatedAt": version.updatedAt,
                "updatedAtRelative": moment(version.updatedAt).calendar(),
                "diff": versionBody(version)
            })));
            Tracker.afterFlush(function() {
                instance.$("code").each(function(i, block) {
                    hljs.highlightBlock(block);
                });
            });
        }
    });
});
