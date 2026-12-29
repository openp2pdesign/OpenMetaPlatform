import { Template } from 'meteor/templating';
import { Settings } from '../../../lib/collections/settings.js';

Template.TOSPage.onCreated(function() {
    this.subscribe('settings');
});

Template.TOSPage.helpers({
    settingsData: () => Settings.findOne()
});
