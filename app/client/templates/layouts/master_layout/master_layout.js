// Load Pnotify
import 'pnotify/dist/pnotify.css';
import PNotify from 'pnotify';
import { userCircle } from '../../../lib/user_circle.js';
PNotify.prototype.options.styling = "bootstrap3";
PNotify.prototype.options.styling = "fontawesome";

var myStack = {
    "dir1": "down",
    "dir2": "right",
    "push": "top"
};

Template.MasterLayout.helpers({
    userCircle: function() {
        const user = Meteor.user();
        return userCircle(user && user._id, user && user.username);
    },
});

Template.MasterLayout.events({
    'click #signout': function(event) {
        event.preventDefault();
        Meteor.logout(function() {
            Router.go('/');
        });
    },
    'click .create-project': function(event, template) {
        event.preventDefault();
        Meteor.call('createProject', function(error, result) {
            if (error) {
                var errorNotice = new PNotify({
                    type: 'error',
                    title: 'Error',
                    text: 'There was an error in creating the project',
                    icon: 'fa fa-cube',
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

                errorNotice.get().click(function() {
                    errorNotice.remove();
                });
            } else {
                Router.go('projectsViz', {
                    _id: result
                });
                var successNotice = new PNotify({
                    type: 'success',
                    title: 'Success',
                    text: 'Project successfully created.',
                    icon: 'fa fa-cube',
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

                successNotice.get().click(function() {
                    successNotice.remove();
                });
            }
        });
    },
});
