import { Template } from 'meteor/templating';
import { i18n } from 'meteor/universe:i18n';
import moment from 'moment';
import { projectPage } from '/client/product.js';

Template.ShellOverview.helpers({
    productPage: () => projectPage,
    date: value => value ? moment(value).format('DD-MM-YYYY HH:mm') : ''
});

Template.ShellEditButton.helpers({
    label: function() {
        return i18n.__('shell_edit', { name: i18n.__('shell_field_' + this.field) });
    }
});
