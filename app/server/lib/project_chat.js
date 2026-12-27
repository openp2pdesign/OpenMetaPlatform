// The chat's own copy of a project's messages (simple-chat's collections:
// simpleChats, one document per message or "joined"/"left" record, with its
// roomId; simpleRooms, one per room, its _id the room's name). The rooms of a
// project are <projectId>-<element> (server/lib/room_id.js); a message sent to
// the bare <projectId> is refused by updateDiscussion only after the chat has
// saved it, so that room counts too.
import { Chats, Rooms } from 'meteor/cesarve:simple-chat/collections';
import { Projects } from '../../lib/collections/projects.js';
import { parseRoomId } from './room_id.js';

// The condition on a room's name: this project's rooms only
const roomsOf = function(projectId) {
    const escaped = projectId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return { $regex: '^' + escaped + '(-|$)' };
};

// Removes a project's messages and rooms (deleteProject)
export const removeProjectChat = async function(projectId) {
    await Chats.removeAsync({ roomId: roomsOf(projectId) });
    await Rooms.removeAsync({ _id: roomsOf(projectId) });
};

// simple-chat writes a "left" record in the room whenever a page that opened
// it closes, also after the project was deleted: remove what it left there
// (simple-chat's onLeft, server/chat.js)
export const cleanDeletedProjectRoom = async function(roomId) {
    const { projectId } = parseRoomId(roomId);
    if (!projectId || await Projects.findOneAsync({ _id: projectId }, { fields: { _id: 1 } })) return;
    await Chats.removeAsync({ roomId: roomId });
    await Rooms.removeAsync({ _id: roomId });
};
