// A person as a picture: a circle in their colour with their initial, as in
// the header (.omp-user), for what can only show an image: the chat. Drawn
// here, from the message's user: nothing is stored, nothing comes from outside,
// and the messages written before have it too.
import { Template } from 'meteor/templating';
import 'meteor/cesarve:simple-chat';
import { userColor } from './presence.js';
import { initialOf } from '/imports/platform/look/header.js';

const escapeXml = text => text.replace(/[&<>"']/g, character => '&#' + character.charCodeAt(0) + ';');

export const userCircle = (userId, username) => 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="' + escapeXml(userColor(userId)) + '"/>' +
    '<text x="20" y="20" dy=".36em" text-anchor="middle" fill="#fff" font-family="IBM Plex Sans, system-ui, sans-serif" font-weight="500" font-size="18">' + escapeXml(initialOf(username)) + '</text></svg>');

// simple-chat's window: {{avatar}} of a message, instead of the one stored
// with it (older messages have a Gravatar)
Template.SimpleChatWindow.helpers({
    avatar: function() {
        return userCircle(this.userId, this.username);
    }
});
