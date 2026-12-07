// Autocomplete searches, as mizzao:autocomplete built them (the package is gone,
// the chat @-mention uses the autocompleteUsernames method; these stay, unused):
// selector { <field>: { $regex, $options } } and options { limit, sort }.
// Only a search on the given field is accepted, the limit is capped and only
// the given fields are published: the client must not choose the selector or
// the fields (e.g. users' emails or services).
import { publishProjectDocuments } from './project_publications.js';

// Checks the client's search; returns the query, sort and limit to use
export const autocompleteSearch = function(selector, options, field) {
  var search = {};
  search[field] = {
    $regex: Match.Where(r => typeof r === 'string' && r.length <= 100),
    $options: Match.Optional(String)
  };
  check(selector, search);
  check(options, Match.Optional(Match.ObjectIncluding({ limit: Match.Optional(Match.Integer) })));
  var limit = Math.min(Math.max((options && options.limit) || 8, 1), 20);
  var query = {};
  query[field] = { $regex: selector[field].$regex, $options: 'i' };
  var sort = {};
  sort[field] = 1;
  return { query: query, sort: sort, limit: limit };
};

// A cursor of the search, on any collection
export const autocompleteCursor = function(collection, selector, options, field, fields) {
  var search = autocompleteSearch(selector, options, field);
  return collection.find(search.query, { fields: fields, sort: search.sort, limit: search.limit });
};

// Publishes the search among the documents of the projects the user can
// read (projectField: the field with their project's id; '_id' for
// Projects), following changes of access. The limit is per project.
// Use: Meteor.publish('x', function(selector, options) {
//     return publishProjectAutocomplete(this, X, selector, options, 'title', { title: 1 });
// });
export const publishProjectAutocomplete = function(sub, collection, selector, options, field, fields, projectField = 'projectId') {
  var search = autocompleteSearch(selector, options, field);
  return publishProjectDocuments(sub, projectId => [collection.find(Object.assign({}, search.query, {
    [projectField]: projectId
  }), { fields: fields, sort: search.sort, limit: search.limit })]);
};
