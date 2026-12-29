// An admin edits another person (Admin, People)
import { Meteor } from 'meteor/meteor';
import { i18n } from 'meteor/universe:i18n';
import { windowDoes } from '../../../lib/window.js';

windowDoes('UserProfileEdit', async function(instance, { _id, profile = {}, emails = [] }) {
    const value = selector => instance.find(selector).value.trim();
    const email = value('#new-email');
    if (!value('#new-firstname')) throw new Error(i18n.__('account_write_firstName'));
    if (!validateEmail(email)) throw new Error(i18n.__('account_write_email'));
    const values = [
        // First what the server can refuse
        ['updateUserEmail', email, emails[0] && emails[0].address],
        ['updateUserFirstName', value('#new-firstname'), profile.firstName],
        ['updateUserLastName', value('#new-lastname'), profile.lastName],
        ['updateUserBio', value('#new-bio'), profile.bio]
    ];
    for (const [method, now, before] of values) {
        if (now !== (before || '')) await Meteor.callAsync(method, _id, now);
    }
});
