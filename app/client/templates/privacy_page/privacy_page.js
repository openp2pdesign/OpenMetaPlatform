import { Template } from 'meteor/templating';
import { Settings } from '../../../lib/collections/settings.js';

Template.PrivacyPage.onCreated(function() {
    this.subscribe('settings');
});

Template.PrivacyPage.helpers({
    settingsData: () => Settings.findOne()
});
