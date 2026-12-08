// The name of a discussion's chat room: <projectId>-<elementId>. A project's
// id never has a "-" (Meteor's Random.id), an element's id may (a product's
// own ids), so the room is cut at its first "-" only. elementId is undefined
// for a room without "-" or with nothing after it.
export const parseRoomId = function(roomId) {
    const dash = roomId.indexOf('-');
    if (dash < 0) return { projectId: roomId, elementId: undefined };
    return { projectId: roomId.slice(0, dash), elementId: roomId.slice(dash + 1) || undefined };
};
