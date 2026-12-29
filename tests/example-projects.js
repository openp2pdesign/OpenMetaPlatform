// Puts five invented projects in a development database, so that the pages are not empty: the people Anna, Ben, Carla,
// Davide and Elena, their descriptions, a few of the product's items, messages, and invitations. Everything goes
// through the app's own methods, as if the people did it; only the days of the last change are set in the database.
// Usage: BASE=http://localhost:3400 tests/run example-projects.js          (again: it makes the projects again)
// The users have the password of the tests (Passw0rd!x). The template's notes are filled; with another product the
// projects have only title, description, people and messages. It refuses to run on an app that is not on this computer.
const { chromium } = require('playwright-core');
const H = require('omp/helpers.js');

const PEOPLE = ['anna', 'ben', 'carla', 'davide', 'elena'];
// Name, surname, bio
const PROFILES = {
  anna: ['Anna', 'Riva', 'I grow vegetables, repair bikes and help neighbours start things together.'], ben: ['Ben', 'Costa', 'Electronics, radios and long evenings at the library.'],
  carla: ['Carla', 'Neri', 'Teacher. I organise the open days.'], davide: ['Davide', 'Sala', 'Carpenter.'], elena: ['Elena', 'Moro', 'I run the workshops for the children.']
};
const day = n => new Date(Date.now() - n * 24 * 3600 * 1000);
const PROJECTS = [{
  title: 'Community garden', description: 'A garden that the neighbours build, water and eat from together', owner: 'anna', invited: ['ben', 'carla'], when: 0, by: 'anna',
  notes: [['Raised beds', 'Six beds, 80 cm apart. The two near the wall stay for the children of the school.'], ['Watering rota', 'Two people a day, early in the morning. In August everybody waters in the evening too.'],
    ['Compost', 'Three bins, turned monthly. No cooked food, or the rats come back.'], ['Tool shed', 'Next to the library door. The key is at the desk.'], ['Open day', 'First Sunday of May, from 10 to 16. Carla prepares the invitation.']],
  chat: [['anna', 'Good morning! I am moving the raised beds on the plan.'], ['ben', 'Fine, I will do the watering rota meanwhile.'], ['carla', 'Can we meet on Thursday about the open day?']],
  about: { 'Raised beds': [['ben', 'Is 60 cm between the beds enough for the wheelbarrow?'], ['anna', 'No, I will make it 80.']], 'Watering rota': [['anna', 'I can do Mondays.'], ['carla', 'Who waters in August, when most people are away?']] }
}, {
  title: 'Repair evenings', description: 'Once a month we repair bikes, lamps and radios at the library', owner: 'ben', invited: ['anna', 'davide'], when: 1, by: 'ben',
  notes: [['What we repair', 'Bikes, lamps, radios and small kitchen machines. No washing machines.'], ['Spare parts', 'A list on the wall, one box for each kind.'], ['The next evening', 'Second Friday of January, at 18.']], chat: [['ben', 'Who brings the soldering irons?']]
}, {
  title: 'Open bike trailer', description: 'A trailer that anyone can build with a saw and a drill', owner: 'anna', invited: [], when: 9, by: 'anna',
  notes: [['Frame', 'Two beams of 120 cm, four of 60 cm.'], ['Wheels', 'From old children\'s bikes, 16 inches.']], chat: []
}, {
  title: 'School workshop kit', description: 'Tools and activities for ten afternoons with the children', owner: 'elena', invited: ['carla', 'anna'], when: 14, by: 'elena',
  notes: [['First afternoon', 'Everybody draws a tool and says what it is for.'], ['Scissors', 'Twelve, four of them for the left hand.']], chat: [['carla', 'I can come on Tuesdays.']]
}, {
  title: 'Solar dryer', description: 'Drying fruit and herbs without electricity', owner: 'anna', invited: ['davide'], when: 30, by: 'davide', notes: [['Box', 'Old window as a lid, black paint inside.']], chat: []
}];

(async () => {
  if (!['localhost', '127.0.0.1'].includes(new URL(H.base).hostname) || !/^mongodb:\/\/(localhost|127\.0\.0\.1)[:/]/.test(H.mongoUrl)) throw new Error('only for an app and a database on this computer: ' + H.base);
  const b = await chromium.launch({ channel: 'chrome' });
  const pages = {};
  await Promise.all(PEOPLE.map(async name => {
    const p = await H.anonymous(b);
    const known = await p.evaluate(([u, pw]) => new Promise(r => Meteor.loginWithPassword(u, pw, e => r(!e))), [name, H.password]);
    if (known) pages[name] = p; else { await p.context().close(); pages[name] = await H.register(b, name); }
  }));
  const call = (name, ...args) => pages[name].evaluate(a => Meteor.callAsync(...a), args);
  for (const name of PEOPLE) for (const [i, field] of ['FirstName', 'LastName', 'Bio'].entries()) await call(name, 'updateUser' + field, await pages[name].evaluate(() => Meteor.userId()), PROFILES[name][i]);
  const client = await H.mongodb().MongoClient.connect(H.mongoUrl); const projects = client.db().collection('projects');
  const ids = Object.fromEntries(await Promise.all(PEOPLE.map(async name => [name, await pages[name].evaluate(() => Meteor.userId())])));
  const hasNotes = await pages.anna.evaluate(() => 'notes' in require('/lib/product.js').productItems);
  for (const example of PROJECTS) {
    // The one of an earlier run
    for (const old of await projects.find({ title: example.title, createdByID: ids[example.owner] }).toArray()) await call(example.owner, 'deleteProject', old._id);
    const id = await call(example.owner, 'createProject');
    const { title, description } = await projects.findOne({ _id: id });
    await call(example.owner, 'updateProjectFields', id, { title: { from: title, to: example.title }, description: { from: description, to: example.description } });
    await call(example.owner, 'updateInvitedUsersToProject', id, example.invited);
    if (hasNotes) for (const [name, text] of example.notes) await call(example.by, 'addItem', id, 'notes', { title: name, text: text });
    for (const [name, text] of example.chat) await call(name, 'SimpleChat.newMessage', text, id + '-project', name, null, name);
    // Messages about one note
    const { notes = [] } = await projects.findOne({ _id: id });
    for (const [title, messages] of Object.entries(example.about || {})) {
      const note = notes.find(n => n.title === title);
      if (note) for (const [name, text] of messages) await call(name, 'SimpleChat.newMessage', text, id + '-' + note._id, name, null, name);
    }
    await projects.updateOne({ _id: id }, { $set: { lastUpdatedAt: day(example.when) } });
    console.log(example.title + ': ' + H.base + '/projects/' + id);
  }
  await client.close(); await b.close();
  console.log('Sign in as anna (owner of three), ben, carla, davide or elena, password ' + H.password);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
