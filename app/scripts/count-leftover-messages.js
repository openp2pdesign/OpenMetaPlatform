// Read-only: COUNTS the chat messages and rooms left over from projects that
// were deleted before deleteProject removed them too (branch actions). It
// deletes nothing, and prints no text and no name.
//
// On a server, with mongosh, for example in the mongo container:
//   docker compose exec -T mongo mongosh "mongodb://USER:PASSWORD@localhost:27017/DBNAME" \
//     --quiet --eval "$(cat app/scripts/count-leftover-messages.js)"
// On a development computer, while `meteor run` is running (its database is on
// the app's port + 1), from app/:
//   MONGO_URL=mongodb://127.0.0.1:3001/meteor meteor node scripts/count-leftover-messages.js
(function() {
    // The project of a room, <projectId>-<element>, cut at its first "-"
    const projectOf = room => String(room).split('-')[0];

    const count = function(projectIds, chats, rooms) {
        const existing = new Set(projectIds.map(String));
        const gone = new Set();
        const result = { messages: 0, joinedOrLeft: 0, rooms: 0 };
        chats.forEach(function(group) {
            if (existing.has(projectOf(group._id))) return;
            gone.add(projectOf(group._id));
            result.messages += group.messages;
            result.joinedOrLeft += group.all - group.messages;
        });
        rooms.forEach(function(room) {
            if (existing.has(projectOf(room))) return;
            gone.add(projectOf(room));
            result.rooms++;
        });
        return 'Left over from ' + gone.size + ' deleted projects: ' + result.messages + ' messages, ' +
            result.joinedOrLeft + ' "joined" or "left" records, ' + result.rooms + ' rooms. Nothing was deleted.';
    };
    // By room: all its documents, and the ones with a text
    const byRoom = [{ $group: {
        _id: '$roomId',
        all: { $sum: 1 },
        messages: { $sum: { $cond: [{ $eq: [{ $type: '$message' }, 'string'] }, 1, 0] } }
    } }];

    if (typeof db !== 'undefined') {
        // mongosh
        print(count(db.getCollection('projects').distinct('_id'),
            db.getCollection('simpleChats').aggregate(byRoom).toArray(),
            db.getCollection('simpleRooms').distinct('_id')));
        return;
    }
    // Node, with Meteor's own MongoDB driver
    const fs = require('fs');
    const path = require('path');
    const root = path.join(require('os').homedir(), '.meteor/packages/npm-mongo');
    const driver = fs.readdirSync(root).map(v => path.join(root, v, 'npm/node_modules/mongodb')).filter(d => fs.existsSync(d)).pop();
    const url = process.env.MONGO_URL || 'mongodb://127.0.0.1:3001/meteor';
    (async function() {
        const client = await require(driver).MongoClient.connect(url, { serverSelectionTimeoutMS: 5000 });
        const database = client.db();
        console.log(count(await database.collection('projects').distinct('_id'),
            await database.collection('simpleChats').aggregate(byRoom).toArray(),
            await database.collection('simpleRooms').distinct('_id')));
        await client.close();
    })().catch(function(error) {
        console.error('Could not count: ' + error.message);
        process.exit(1);
    });
})();
