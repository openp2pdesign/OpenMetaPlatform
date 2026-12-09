// "Who is here": the users who have this project open now, each in their
// colour (client/lib/presence.js)
import { whoIsHere } from '../../../lib/presence.js';

Template.PresenceList.helpers({
    users: function() {
        return whoIsHere();
    }
});
