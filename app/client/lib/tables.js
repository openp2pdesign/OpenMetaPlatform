// The app's tables, drawn by the dataTable template (client/lib/data_table):
// {{> dataTable table=Tables.Discussions selector=... class="..."}}. The product
// adds its own tables to Tables (imports/product/ui/tables.js).
import { Template } from 'meteor/templating';
import moment from 'moment';
import { Discussions } from '../../lib/collections/discussions.js';

export const Tables = {};

Template.registerHelper('Tables', Tables);

// Table of discussions
Tables.Discussions = {
    collection: Discussions,
    pub: "discussions",
    extraFields: ['icon'],
    columnDefs: [{
        "targets": 2,
        "className": "text-center",
        "width": "50px"
    }],
    columns: [{
        data: "_id",
        title: '<i class="fa fa-file" aria-hidden="true"></i> ID'
    }, {
        data: "attachedToDescription",
        title: '<i class="fa fa-book" aria-hidden="true"></i> Element',
        render: function(val, type, doc) {
            return '<i class="'+doc.icon+'"></i> '+val;
        }
    }, {
        data: "numberOfComments",
        title: '<i class="fa fa-comments" aria-hidden="true"></i>',
        render: function(val, type, doc) {
            return '<span class="badge rounded-pill bg-secondary">'+val+'</span>';
        }
    }, {
        data: "createdBy",
        title: '<i class="fa fa-user" aria-hidden="true"></i> Created by'
    }, {
        data: "createdAt",
        title: '<i class="fa fa-clock-o" aria-hidden="true"></i> Created at',
        render: function(val, type, doc) {
            if (val instanceof Date) {
                return moment(val).calendar() + " -- " + val;
            } else {
                return "Never";
            }
        }
    }, {
        title: '<i class="fa fa-tasks" aria-hidden="true"></i> Actions',
        tmpl: Template.DiscussionButtons
    }],
    responsive: true,
    autoWidth: false
};
