import { normalizeUsername } from './normalize_username.js';

// The fields of a new account, checked on the server too (with the e-mail and
// the password, useraccounts' own). Whether a username is taken:
// Accounts.createUser refuses it, and the form asks userExists before.
AccountsTemplates.addFields([{
    _id: 'username',
    type: 'text',
    displayName: "Username",
    required: true,
    // Lowercase, no spaces (see lib/normalize_username.js).
    transform: normalizeUsername
}, {
    _id: 'firstName',
    type: 'text',
    displayName: "Name",
    required: true
}, {
    _id: 'lastName',
    type: 'text',
    displayName: "Surname",
    required: true
}]);

// The shortest new password: useraccounts' own (6)
export const passwordMinLength = AccountsTemplates.getField('password').minLength;

// The forms are the platform's (client/templates/login, client/templates/me).
// useraccounts makes the accounts, with its method ATCreateUserServer.
AccountsTemplates.configure({
    forbidClientAccountCreation: false,
    // "Login forbidden", not whether it was the user or the password
    overrideLoginErrors: true,
    sendVerificationEmail: false,
    // Off: on useraccounts:core 1.17 it crashes the sign-in and sign-up
    // forms. The app normalizes usernames itself (lib/normalize_username.js).
    lowercaseUsername: false
});

// Enable user editing
// (userId is the user making the change, doc the user being changed)
Meteor.users.allow({
    // Users can update only their own profile, unless they are admin; nobody
    // can change other fields from the client (services, ...; e-mails go
    // through the updateUserEmail method, which checks them)
    // Async: on the server, alanning:roles 4 reads roles asynchronously
    // (allow-deny waits for the result).
    update: async function(userId, doc, fieldNames, modifier) {
        var editableFields = fieldNames.every(function(field) {
            return field === 'profile';
        });
        return !!userId && editableFields &&
            (userId === doc._id || await Roles.userIsInRoleAsync(userId, ['admin']));
    },
    // Users can delete only their own account, unless they are admin
    remove: async function(userId, doc) {
        return !!userId &&
            (userId === doc._id || await Roles.userIsInRoleAsync(userId, ['admin']));
    }
});
