import { Projects } from '../lib/collections/projects.js';
import { Settings } from '../lib/collections/settings.js';
import { Discussions } from '../lib/collections/discussions.js';
import { ProjectStats } from '../lib/collections/projectstats.js';
import { InvitedUsersToProjects } from '../lib/collections/invited_users_to_projects.js';
import { ProjectVersions } from '../lib/collections/project_versions.js';
import { autocompleteSearch, publishProjectAutocomplete } from './lib/autocomplete.js';
import { publishProjectDocuments, publishProjectMembers } from './lib/project_publications.js';
import { settingsFields } from '../lib/product.js';

// What belongs to a project is published only for the projects the user can
// read (owner, invited, admin: server/lib/permissions.js), and follows
// changes of who can read them (server/lib/project_publications.js).
// Anonymous users receive no project.

// Publish projects
Meteor.publish('projects', function() {
    return publishProjectDocuments(this, projectId => [Projects.find({ '_id': projectId })]);
});
// The user's own projects
Meteor.publish('myprojects', function() {
    if (!this.userId) {
        this.ready();
        return;
    }
    return Projects.find({'createdByID': this.userId });
});

// Publish users (public fields only: no e-mails): the people who share a
// project with the user, and the user; an admin gets everyone
Meteor.publish('usersList', function() {
    return publishProjectMembers(this, {
        'username': 1,
        'profile.firstName': 1,
        'profile.lastName': 1,
        'profile.bio': 1
    });
});

// Each user gets their own role assignments (alanning:roles 3 doesn't
// publish them), for Roles.userIsInRole (client) and {{#if isInRole 'admin'}}.
Meteor.publish(null, function () {
    if (this.userId) {
        return Meteor.roleAssignment.find({ 'user._id': this.userId });
    }
    this.ready();
});

// Users with their e-mails and all role assignments, for the users table of
// the admin page (its Roles column and Make / Remove Admin button): admins
// only.
Meteor.publish("adminUsers", async function () {
  if (!this.userId || !await Roles.userIsInRoleAsync(this.userId, 'admin')) {
    this.ready();
    return;
  }
  return [
    Meteor.users.find({}, {
      fields: {
        'emails': 1,
        'username': 1,
        'profile.firstName': 1,
        'profile.lastName': 1,
        'profile.bio': 1
      }
    }),
    Meteor.roleAssignment.find({})
  ];
});

// The settings fields (lib/product.js), by who receives them: only the
// declared ones (a field stored but not declared, e.g. another product's,
// goes to no one)
const settingsProjection = function(secret) {
  const fields = {};
  settingsFields.filter(field => field.secret === secret).forEach(function(field) {
    fields[field.key] = 1;
  });
  return fields;
};

// The public settings, for every client (also logged out: the terms of
// service and privacy pages)
Meteor.publish('settings', function () {
  return Settings.find({}, { fields: settingsProjection(false) });
});

// The secret settings (e.g. an API key), for admins only (the Admin page)
Meteor.publish('adminSettings', async function () {
  const secret = settingsProjection(true);
  if (!this.userId || !await Roles.userIsInRoleAsync(this.userId, 'admin') || Object.keys(secret).length === 0) {
    this.ready();
    return;
  }
  return Settings.find({}, { fields: secret });
});

// Publish the discussions of the projects the user can read
Meteor.publish('discussions', function() {
    return publishProjectDocuments(this, projectId => [Discussions.find({ 'projectId': projectId })]);
});

// Publish the stats of the projects the user can read
Meteor.publish('projectstats', function() {
    return publishProjectDocuments(this, projectId => [ProjectStats.find({ 'projectId': projectId })]);
});

// The version history of one project (platform 0.4: no longer in the project
// document), for its Versions and JSON tabs: its readers only, and only while
// they can read it
Meteor.publish('projectVersions', function(projectId) {
    check(projectId, String);
    return publishProjectDocuments(this, id => id === projectId ? [ProjectVersions.find({ 'projectId': id })] : []);
});

// Publish projects for autocomplete forms (among the ones the user can read)
Meteor.publish("autocompleteProjects", function(selector, options) {
  return publishProjectAutocomplete(this, Projects, selector, options,
    'title', { 'title': 1 }, '_id');
});

// Publish users for autocomplete forms (among the people who share a project
// with the user, and the user)
Meteor.publish("autocompleteUsers", function(selector, options) {
  const search = autocompleteSearch(selector, options, 'username');
  return publishProjectMembers(this, { 'username': 1, 'profile.firstName': 1, 'profile.lastName': 1 },
    search.query, { sort: search.sort, limit: search.limit });
});

// Publish who is invited to the projects the user can read
Meteor.publish("invitedUsersToProjects", function() {
  return publishProjectDocuments(this, projectId => [InvitedUsersToProjects.find({ 'projectId': projectId })]);
});
