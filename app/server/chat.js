// The chat's server-side checks (the rest of its configuration is in
// lib/collections/discussions.js). A room is <projectId>-<element> (cut at
// its first "-", server/lib/room_id.js):
// - reading it (receiving its messages, joining it, marking its messages as
//   received or viewed) needs canReadProject: the project's owner, its
//   invited users and admins (simple-chat's canRead, 0.6.3; the others get an
//   empty subscription and Meteor.Error('not-authorized'));
// - posting in it needs canEditProject, checked before the message is saved.
// Joining, receipts and views need a logged-in user, and usernames, display
// names and avatars come from the server, not the client.
import { SimpleChat } from 'meteor/cesarve:simple-chat/config';
import { Gravatar } from 'meteor/jparker:gravatar';
import { canEditProject, canReadProject } from './lib/permissions.js';
import { cleanDeletedProjectRoom } from './lib/project_chat.js';
import { parseRoomId } from './lib/room_id.js';

SimpleChat.configure({
    canRead: function(userId, roomId) {
        return canReadProject(userId, parseRoomId(roomId).projectId);
    },
    canPost: function(userId, roomId) {
        return canEditProject(userId, parseRoomId(roomId).projectId);
    },
    requireLogin: true,
    usernameFromUser: true,
    // "firstName lastName" from the profile (as the chat window shows it),
    // or the username if both are empty
    nameFromUser: function(user) {
        var profile = user.profile || {};
        var name = [profile.firstName, profile.lastName].filter(function(part) {
            return typeof part === 'string' && part.trim();
        }).join(' ');
        return name || user.username;
    },
    // The Gravatar of the account's first email, the same URL that sign-up
    // stores in profile.avatar (lib/accounts.js); not profile.avatar itself,
    // which the client can change
    avatarFromUser: function(user) {
        var email = user.emails && user.emails[0] && user.emails[0].address;
        return email ? Gravatar.imageUrl(email, {
            size: 34,
            default: 'identicon'
        }) : undefined;
    },
    // A page that had the room open closes: nothing stays of a room whose
    // project was deleted meanwhile
    onLeft: function(roomId) {
        return cleanDeletedProjectRoom(roomId);
    }
});
