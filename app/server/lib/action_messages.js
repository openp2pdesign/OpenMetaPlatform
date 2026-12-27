// The messages of a project's discussions, as its list of actions needs them
// (server/lib/actions.js). The ONLY place that reads messages, their replies
// and their mentions for that list: when discussions save replies and mentions
// as ids, only this file changes.
//
//   await readMessages(projectId, namesWith) -> [{
//       id,            the message's id (never changes)
//       date,          Date
//       authorId,      the person's id, or null
//       discussionId,
//       attachedTo,    what the discussion is about: 'project', a field of
//                      the project or an item's id
//       replyTo,       the id of the message it answers: always null today
//       mentions       the ids of the people it mentions, in order
//   }]
//
// namesWith(authors): given the messages' authors ([{ id, username }]), the
// usernames of all the project's people, theirs too (Map of id -> username or
// null). No text leaves this file.
import { Discussions } from '../../lib/collections/discussions.js';

// The chat saves a message's text with its HTML characters escaped
const ESCAPES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };
const unescapeHtml = text => text.replace(/&(?:amp|lt|gt|quot|#x27);/g, entity => ESCAPES[entity]);

const WORD = /[\p{L}\p{N}_]/u;
// Whether a username can end here: not in the middle of a longer name
// ("@ben" in "@benjamin", "@ben-k", "@ben.k"), but "@ben." and "@ben," are ben
const endsHere = function(rest) {
    if (!rest) return true;
    if (WORD.test(rest[0])) return false;
    return !(/[.-]/.test(rest[0]) && rest.length > 1 && WORD.test(rest[1]));
};

// The ids of the people mentioned in a text as "@username", each once
const mentionedIn = function(body, people) {
    const text = unescapeHtml(body);
    const names = Array.from(people).filter(([, username]) => username)
        .map(([id, username]) => ({ id: id, name: username.toLowerCase() }))
        .sort((a, b) => b.name.length - a.name.length);
    const found = [];
    for (let at = text.indexOf('@'); at >= 0; at = text.indexOf('@', at + 1)) {
        // An e-mail address is not a mention
        if (at > 0 && WORD.test(text[at - 1])) continue;
        const after = text.slice(at + 1);
        const person = names.find(({ name }) => after.slice(0, name.length).toLowerCase() === name && endsHere(after.slice(name.length)));
        if (person && !found.includes(person.id)) found.push(person.id);
    }
    return found;
};

export const readMessages = async function(projectId, namesWith) {
    const discussions = await Discussions.find({ projectId: projectId }, {
        fields: { attachedTo: 1, comments: 1 },
        sort: { createdAt: 1, _id: 1 }
    }).fetchAsync();
    const authors = [];
    discussions.forEach(discussion => (discussion.comments || []).forEach(function(comment) {
        authors.push({ id: comment.createdByID, username: comment.createdBy });
    }));
    const people = await namesWith(authors);
    const messages = [];
    const used = new Set();
    discussions.forEach(function(discussion) {
        (discussion.comments || []).forEach(function(comment, index) {
            // A comment's id comes from the client when updateDiscussion is
            // called directly: anything but a new id of the usual form is
            // replaced with the comment's place (comments are only added)
            const given = comment.commentId;
            const good = typeof given === 'string' && /^[A-Za-z0-9]{17}$/.test(given) && !used.has(given) && !people.has(given);
            const id = good ? given : discussion._id + ':' + (index + 1);
            used.add(id);
            const body = typeof comment.body === 'string' ? comment.body : '';
            messages.push({
                id: id,
                date: new Date(comment.createdAt),
                authorId: comment.createdByID || null,
                discussionId: discussion._id,
                attachedTo: discussion.attachedTo,
                replyTo: null,
                mentions: mentionedIn(body, people)
            });
        });
    });
    return messages;
};
