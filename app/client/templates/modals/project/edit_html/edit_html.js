import { currentProjectId } from '../../../../lib/current_project.js';
import { formSession } from '../../../../lib/form_session.js';
// Load Pnotify
import 'pnotify/dist/pnotify.css';
import PNotify from 'pnotify';
PNotify.prototype.options.styling = "bootstrap3";
PNotify.prototype.options.styling = "fontawesome";
// jquery
import { $ } from 'meteor/jquery';
// Random id
import { Random } from 'meteor/random';
// Load Projects and Settings
import { Projects } from '../../../../../lib/collections/projects.js';
import { Settings } from '../../../../../lib/collections/settings.js';

// The notices this modal showed before (PNotify)
const notify = function(type, title, text) {
    const notice = new PNotify({
        type: type,
        title: title,
        text: text,
        icon: 'fa fa-cubes',
        addclass: 'pnotify stack-topright',
        animate: {
            animate: true,
            in_class: 'slideInDown',
            out_class: 'slideOutUp'
        },
        buttons: {
            closer: true,
            sticker: false
        }
    });
    notice.get().click(function() {
        notice.remove();
    });
};

/*****************************************************************************/
/* EditHtml: Event Handlers */
/*****************************************************************************/
Template.EditHtml.events({
    // Saves the changed field with the value it started from (the form
    // rules, client/lib/form_session.js): closes on success, stays open on a
    // conflict (both values and a choice are shown under the field) or when
    // the project is gone
    'click #confirm': function(event, template) {
        event.preventDefault();
        template.form.save().then(function(result) {
            if (result.status === 'ok' || result.status === 'unchanged') {
                if (result.status === 'ok') {
                    notify('success', 'Success', 'Project successfully edited.');
                }
                Modal.hide(template);
            }
        }, function(error) {
            notify('error', 'Error', 'There was an error in editing the project.');
        });
    }
});

/*****************************************************************************/
/* EditHtml: Helpers */
/*****************************************************************************/
Template.EditHtml.helpers({
    data: function() {
        // Return helper values for the template
        var thisProject = Projects.findOne({'_id': currentProjectId() });
        return {
            "project": thisProject,
            "id": this.field,
            "field": thisProject[this.field]
        }
    }
});

/*****************************************************************************/
/* EditHtml: Lifecycle Hooks */
/*****************************************************************************/
Template.EditHtml.onCreated(function() {
    // Set the discuss to show to the element
    Session.set('discussionToShow', currentProjectId() + "-" + this.data.field);
});

Template.EditHtml.onRendered(function() {
    // The field's value is copied when the modal opens, never replaced while
    // the user types, updated live otherwise (client/lib/form_session.js)
    const projectId = this.data.project;
    this.form = formSession(this, {
        projectId: projectId,
        read: () => Projects.findOne({ '_id': projectId }),
        root: () => this.find('.modal-content'),
        changedBy: function() {
            const project = Projects.findOne({ '_id': projectId }, { fields: { lastUpdatedBy: 1 } });
            return project && project.lastUpdatedBy;
        }
    });
});

Template.EditHtml.onDestroyed(function() {});
