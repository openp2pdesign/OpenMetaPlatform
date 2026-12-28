// The networks of a project (projectNetwork and similarToMe, docs/platform/NETWORKS.md): who may ask, the ids in place
// of the codes, what the service and the database never receive, the kept results, and what happens when the analysis
// service does not answer. The app talks to a FALSE service, made here: it answers something simple, or it is slow,
// stopped or wrong, and it writes down what it receives. Only the example of tests/fixtures/ goes to the real one.
// Usage: node tests/networks.js   (or tests/run networks.js). The app must run with ANALYSIS_URL=http://127.0.0.1:8099
// (another address: the same ANALYSIS_URL here). ANALYSIS_REAL_URL: the real service (default http://127.0.0.1:8000,
// analysis/README.md); without it the numbers are not checked, and a line says so. SERVER_LOG: the app's output, to look
// for ids in it. Admin ADMIN_USER / PASSWORD, signed up here on an empty database. It leaves users behind: a test
// database only. It takes about 90 seconds: the app waits 65 for a slow service.
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const zlib = require('zlib');
const { base, mongoUrl, adminUser, password, mongodb } = require('./omp/helpers.js');
const serviceUrl = new URL(process.env.ANALYSIS_URL || 'http://127.0.0.1:8099');
const realUrl = process.env.ANALYSIS_REAL_URL || 'http://127.0.0.1:8000';
const sleep = ms => new Promise(done => setTimeout(done, ms));

// A minimal DDP client: connect, call methods, subscribe
const ddp = () => new Promise((resolve, reject) => {
  const ws = new WebSocket(base.replace(/^http/, 'ws') + '/websocket');
  const pending = new Map(); const received = new Set(); let next = 1;
  const send = (msg, data) => new Promise(done => { const id = String(next++); pending.set(id, done); ws.send(JSON.stringify({ msg, id, ...data })); });
  ws.onerror = e => reject(new Error('DDP: ' + (e.message || 'connection failed')));
  ws.onmessage = event => {
    const m = JSON.parse(event.data);
    const finish = (id, value) => { if (pending.has(id)) { pending.get(id)(value); pending.delete(id); } };
    if (m.msg === 'ping') ws.send(JSON.stringify({ msg: 'pong', id: m.id }));
    else if (m.msg === 'connected') resolve({
      received,
      call: (method, ...params) => send('method', { method, params }),
      sub: (name, ...params) => send('sub', { name, params }),
      close: () => ws.close()
    });
    else if (m.msg === 'result') finish(m.id, m.error ? { error: m.error.error, why: (m.error.details || {}).why, whole: m.error } : { result: m.result });
    else if (m.msg === 'added') received.add(m.collection);
    else if (m.msg === 'ready') m.subs.forEach(id => finish(id, { ready: true }));
    else if (m.msg === 'nosub') finish(m.id, { error: m.error ? m.error.error : 'stopped' });
  };
  ws.onopen = () => ws.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1', 'pre2', 'pre1'] }));
});
const digest = { digest: crypto.createHash('sha256').update(password).digest('hex'), algorithm: 'sha-256' };

let failures = 0;
const check = (what, ok, details) => {
  if (!ok) failures++;
  console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok || details === undefined ? '' : ': ' + JSON.stringify(details).slice(0, 1500)));
};
const same = (what, got, want) => check(what, JSON.stringify(got) === JSON.stringify(want), { got, want });

// ---------------------------------------------------------------- the false service
const ERROR_TEXT = 'zqserviceerror';
const service = {
  modes: new Map(),   // project -> how it answers (default: 'simple')
  requests: [],       // { project, kind, body (text), request }
  version: '1', now: 0, most: 0
};
// Not the real numbers: everybody in the actions, an edge for each mention, the degree is 1 for all
const simple = (kind, { actions: { actions }, networks = [], periods = [{}], measures = [], person }) => {
  const people = [...new Set(actions.flatMap(a => [a.actor, a.object].filter(w => w.kind === 'person' && w.id).map(w => w.id).concat(a.mentions)))].sort();
  const made = { made_with: { platform_analysis: service.version }, cite: 'x' };
  if (kind === 'similar') return { version: '1', network: 'changes', person, from: null, to: null, people: Object.fromEntries(people.filter(p => p !== person).map(p => [p, 0.5])), ...made };
  return { version: '1', nodes: people.map(id => ({ id })),
    edges: actions.flatMap(a => a.mentions.map(m => ({ id: 'answered/' + a.id + '/person:' + m, source: a.actor.id, target: m, directed: true, network: 'discussions', interaction: 'mentioned', date: a.date }))),
    measures: Object.fromEntries(networks.map(n => [n, { periods: periods.map(p => ({ from: p.from, to: p.to, parts: 1, people: Object.fromEntries(people.map(id => [id, Object.fromEntries(measures.map(m => [m, 1]))])) })), highest: {} }])), ...made };
};
const changed = change => (kind, request) => { const answer = simple(kind, request); change(answer); return answer; };
const WRONG = {
  'a list': () => [],
  'no nodes': changed(a => { delete a.nodes; }),
  'the code of nobody': changed(a => { a.nodes.push({ id: 'P0123456789abcdef' }); }),
  'a text in place of a number': changed(a => { Object.values(Object.values(a.measures)[0].periods[0].people)[0].degree = ERROR_TEXT; }),
  'a period less': changed(a => { Object.values(a.measures)[0].periods.pop(); })
};
const server = http.createServer(async (req, res) => {
  const parts = []; for await (const part of req) parts.push(part);
  const body = Buffer.concat(parts).toString();
  const kind = req.url.replace('/v1/', ''), request = JSON.parse(body), project = request.actions.project;
  service.requests.push({ project, kind, body, request });
  const mode = service.modes.get(project) || 'simple';
  service.now++; service.most = Math.max(service.most, service.now);
  res.on('close', () => { service.now--; });
  const send = (status, content) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(typeof content === 'string' ? content : JSON.stringify(content)); };
  if (mode === 'silent') return;
  if (mode === 'broken') return req.socket.destroy();
  if (typeof mode === 'number') return send(mode, { error: ERROR_TEXT });
  if (mode === 'text') return send(200, '<p>' + ERROR_TEXT);
  if (mode === 'real') { const r = await fetch(realUrl + req.url, { method: 'POST', body }); return send(r.status, await r.text()); }
  if (mode === 'later') await sleep(1500);
  if (typeof mode === 'function') return send(200, mode(kind, request));
  send(200, simple(kind, request));
});
const listen = () => new Promise((done, failed) => server.once('error', failed).listen(Number(serviceUrl.port), serviceUrl.hostname, done));
const stop = () => new Promise(done => { server.close(done); server.closeAllConnections(); });
const asked = pid => service.requests.filter(r => r.project === pid).length;

(async () => {
  await listen();
  const mc = await mongodb().MongoClient.connect(mongoUrl); const db = mc.db();
  const log = process.env.SERVER_LOG, logStart = log ? fs.statSync(log).size : 0;
  const results = db.collection('networkResults');
  const t = Date.now().toString(36);
  const TEXT = 'zqtext' + t;
  const usernames = new Set(), userIds = new Set(), answers = [];
  const signIn = async (username, create) => {
    const c = await ddp();
    if (create) {
      const made = await c.call('ATCreateUserServer', { username, email: username + '@mail' + TEXT + '.org', password: digest, profile: { firstName: TEXT, lastName: TEXT } });
      if (made.error) throw new Error('sign-up of ' + username + ': ' + JSON.stringify(made));
    }
    const login = await c.call('login', { user: { username }, password: digest });
    if (login.error) throw new Error('login as ' + username + ': ' + login.error);
    c.id = login.result.id; c.username = username; usernames.add(username); userIds.add(c.id);
    c.ok = async (...call) => { const r = await c.call(...call); if (r.error) throw new Error(call[0] + ': ' + r.error); return r.result; };
    c.say = (room, text) => c.ok('SimpleChat.newMessage', text + ' ' + TEXT, room, c.username, null, null, null);
    return c;
  };
  const admin = await signIn(adminUser, !(await db.collection('users').findOne({ username: adminUser })));
  const [anna, ben, carla, dora, eva, finn, outsider] = [await signIn('anna' + t, true), await signIn('ben' + t, true), await signIn('carla' + t, true), await signIn('dora' + t, true), await signIn('eva' + t, true), await signIn('finn' + t, true), await signIn('out' + t, true)];
  const anonymous = await ddp();
  const network = async (who, pid, options) => { const r = await who.call('projectNetwork', pid, options); answers.push(r); return r; };
  const similar = async (who, pid, options) => { const r = await who.call('similarToMe', pid, options); answers.push(r); return r; };
  const failed = r => [r.error, r.why];
  const invite = (pid, ...people) => anna.ok('updateInvitedUsersToProject', pid, people.map(p => p.username));
  const newProject = async (...people) => { const pid = await anna.ok('createProject'); await invite(pid, ...people); return pid; };
  const projects = [];
  const project = async (...people) => { const pid = await newProject(...people); projects.push(pid); return pid; };

  // The app must ask this service
  const p1 = await project(ben, carla, dora);
  await network(anna, p1);
  if (!asked(p1)) { console.error('FAIL the app does not ask the service of this test: start it with ANALYSIS_URL=' + serviceUrl.origin + ' (tests/README.md)'); process.exit(1); }

  // ================================================================ slow, started now and read at the end
  // (eva and finn do nothing else in the meantime: a calculation of theirs would wait for its turn)
  const slow = (async () => {
    const [without, withOld] = [await project(eva), await project(finn)];
    await network(finn, withOld);
    await anna.say(withOld + '-project', 'new');
    service.modes.set(without, 'silent'); service.modes.set(withOld, 'silent');
    const start = Date.now(), timed = p => p.then(r => ({ ...r, seconds: (Date.now() - start) / 1000 }));
    const waiting = [timed(network(eva, without)), timed(network(finn, withOld)), timed(similar(admin, without, { network: 'changes' }))];
    await sleep(300);
    // The second calculation of the same person waits here, and gives up after 60 seconds
    const second = timed(network(eva, without, { measures: ['degree'] }));
    const quick = await timed(eva.call('userExists', eva.username));
    check('slow: the other methods of the same person do not wait', quick.seconds < 3, quick);
    return { without, withOld, results: await Promise.all([...waiting, second]) };
  })();

  // ================================================================ the example of tests/fixtures
  const real = await fetch(realUrl + '/health').then(r => r.ok, () => false);
  {
    const pid = await project(ben, carla);
    const doc = await db.collection('projects').findOne({ _id: pid });
    const omd = Array.isArray(doc.processes);
    const kind = omd ? 'activities' : 'notes';
    const p0 = omd && doc.processes[0];
    const add = async who => (omd ? await who.ok('addActivity', pid, p0.id, { title: TEXT, description: TEXT, time: { start: { $date: 1772323200000 }, end: { $date: 1772409600000 } }, participation: 'Shared control',
      ...Object.fromEntries(['subject', 'object', 'outcome', 'tools', 'rules', 'roles', 'community'].map(e => [e, { title: e, description: TEXT, id: 'x' }])), processId: p0.id, processTitle: p0.title })
      : await who.ok('addItem', pid, 'notes', { title: TEXT, text: TEXT })).itemId;
    const [one, two] = [await add(anna), await add(ben)];
    let title = TEXT;
    for (const n of [1, 2, 3]) { await carla.ok('updateItem', pid, kind, one, { title: { from: title, to: TEXT + n } }); title = TEXT + n; }
    await anna.say(pid + '-' + one, 'What do you think, @' + ben.username + '?');
    // In the example Ben's message is a reply. The platform has no replies yet (ACTIONS.md): a mention gives the same numbers
    await ben.say(pid + '-' + one, 'Fine, @' + anna.username);
    await carla.say(pid + '-' + one, 'Fine for me too');
    if (omd) await ben.ok('deleteActivity', pid, p0.id, two); else await ben.ok('removeItem', pid, 'notes', two);
    // PREPARED: the versions 2 minutes older, because those of the last 60 seconds are not in the list
    await db.collection('projectVersions').updateMany({ projectId: pid }, [{ $set: { updatedAt: { $subtract: ['$updatedAt', 120000] } } }]);
    if (!real) console.log('SKIP the numbers of the example: no real service at ' + realUrl);
    else {
      service.modes.set(pid, 'real');
      const { result, error, why } = await network(anna, pid);
      check(`the example, made with ${kind}: the real service answers`, !!result, { error, why });
      // Degree, in-degree, out-degree, betweenness, PageRank, closeness, eigenvector: those of analysis/tests/test_example.py
      const TALK = [2, 1, 1, 0, 0.5, 1, 0.707], TWO = [1, null, null, 0, 0.5, 1, 0.707], NOBODY = [0, 0, 0, null, null, null, null], NONE = [0, null, null, null, null, null, null];
      const values = (net, who) => ['degree', 'in_degree', 'out_degree', 'betweenness', 'pagerank', 'closeness', 'eigenvector'].map(m => { const v = result.measures[net].periods[0].people[who.id][m]; return v === undefined || v === null ? null : Math.round(v * 1000) / 1000; });
      same('the example: the measures of the discussions', [anna, ben, carla].map(w => values('discussions', w)), [TALK, TALK, NOBODY]);
      same('the example: the measures of the changes', [anna, ben, carla].map(w => values('changes', w)), [TWO, NONE, TWO]);
      const messages = (await db.collection('discussions').findOne({ projectId: pid })).comments.map(c => c.commentId);
      const edges = result.edges.map(e => [e.id, e.source, e.target, e.directed, e.network, e.interaction]);
      same('the example: the edges, with the real ids also in their own ids', edges, [
        [edges[0][0].split('/person:')[0] + '/person:' + anna.id, carla.id, anna.id, false, 'changes', 'changed'],
        ['answered/' + messages[0] + '/person:' + ben.id, anna.id, ben.id, true, 'discussions', 'mentioned'],
        ['answered/' + messages[1] + '/person:' + anna.id, ben.id, anna.id, true, 'discussions', 'mentioned']]);
      same('the example: who is similar', [(await similar(anna, pid, { network: 'discussions' })).result.people, (await similar(anna, pid, { network: 'changes' })).result.people], [{ [ben.id]: 0 }, { [carla.id]: 0 }]);
      same('... and for who has no edges there, nobody', (await similar(carla, pid, { network: 'discussions' })).result, { people: {} });
      check('... made_with and cite', result.made_with.platform_analysis && result.made_with.igraph && result.made_with.networkx && /^10\./.test(result.cite), result.made_with);
    }
  }

  // ================================================================ who may ask, and the answer
  {
    const n = { network: 'changes' };
    const all = [anna, admin, ben, outsider, anonymous];
    const got = []; for (const who of all) got.push(await network(who, p1));
    same('projectNetwork: the owner, an admin and an invited person; not a stranger nor who is not logged in', got.map(r => r.error || 'ok'), ['ok', 'ok', 'ok', 'not-authorized', 'not-authorized']);
    same('... all the same network', [got[1].result, got[2].result], [got[0].result, got[0].result]);
    const near = []; for (const who of all) near.push(await similar(who, p1, n));
    same('similarToMe: the same people, and an empty answer for who is not logged in', near.map(r => r.error || Object.keys(r.result.people).length > 0), [true, false, true, 'not-authorized', false]);
    same('... an admin who is not in the network, and who is not logged in: only an empty list', [near[1].result, near[4].result], [{ people: {} }, { people: {} }]);
    check('... never the person who asks', !(anna.id in near[0].result.people) && !(ben.id in near[2].result.people));
    same('a project that does not exist', [(await network(anna, 'nothing')).error, (await network(admin, 'nothing')).error, (await network(anonymous, 'nothing')).error, (await similar(anna, 'nothing', n)).error, (await similar(admin, 'nothing', n)).error, (await similar(anonymous, 'nothing', n)).result],
      ['not-authorized', 'not-found', 'not-authorized', 'not-authorized', 'not-found', { people: {} }]);
    same('an id that is not a text', [(await network(anna, { $ne: 1 })).error, (await similar(anna, { $ne: 1 }, n)).error], ['not-authorized', 'not-authorized']);
    const { result } = got[0];
    same('the answer has only these keys', Object.keys(result), ['people', 'nodes', 'edges', 'measures', 'actionsSign', 'calculatedAt', 'old', 'made_with', 'cite']);
    same('the people: id and username', result.people.map(p => JSON.stringify(p)).sort(), [anna, ben, carla, dora].map(p => JSON.stringify({ id: p.id, username: p.username })).sort());
    check('when it was calculated, not old', Math.abs(Date.now() - new Date(result.calculatedAt)) < 60000 && result.old === false, result.calculatedAt);
    const before = asked(p1);
    const wrong = [{ person: ben.id }, { edges: 1 }, { networks: [] }, { networks: ['people'] }, { measures: 'degree' }, { measures: ['size'] }, { resolution: 0 }, { resolution: 11 }, { resolution: '1' },
      { periods: [] }, { periods: Array(61).fill({}) }, { periods: [{ from: '2026-02-30' }] }, { periods: [{ from: '2026-03-02', to: '2026-03-01' }] }, { periods: [{ until: '2026-03-01' }] }, 'all', []];
    const refused = []; for (const options of wrong) refused.push((await network(wrong.indexOf(options) % 2 ? dora : ben, p1, options)).error);
    same('wrong options of projectNetwork', refused, wrong.map(() => 'invalid-options'));
    const wrongSimilar = [undefined, {}, { network: 'all' }, { network: 'changes', person: ben.id }, { network: 'changes', period: { from: 'today' } }];
    same('wrong options of similarToMe, also a person', (await Promise.all(wrongSimilar.map(o => similar(dora, p1, o)))).map(r => r.error), wrongSimilar.map(() => 'invalid-options'));
    same('... and the service is not asked', asked(p1), before);
  }

  // ================================================================ the kept results
  {
    const pid = await project(ben, carla, dora);
    await anna.say(pid + '-project', 'Hello @' + ben.username);
    const options = { networks: ['changes', 'discussions'], measures: ['pagerank', 'degree'], periods: [{ from: '2026-03-01' }] };
    const first = (await network(anna, pid, options)).result;
    const again = (await network(ben, pid, { periods: [{ to: null, from: '2026-03-01' }], resolution: 2, measures: ['degree', 'pagerank', 'degree'] })).result;
    same('the same options, in another order: one calculation, the same answer', [asked(pid), again], [1, first]);
    const { edges, ...rest } = first;
    const less = (await network(carla, pid, { ...options, edges: false })).result;
    same('edges: false: the rest of the same kept result, without a calculation', [asked(pid), less], [1, rest]);
    check('... there were edges, and a short sign', edges.length === 1 && /^[0-9a-f]{16}$/.test(first.actionsSign), first);
    await ben.say(pid + '-project', 'And @' + anna.username);
    const next = (await network(carla, pid, { ...options, edges: false })).result;
    check('a new action: a new calculation, and another sign', asked(pid) === 2 && next.actionsSign !== first.actionsSign && !('edges' in next), next);
    const full = (await network(carla, pid, options)).result;
    same('... then its edges, from the same calculation', [asked(pid), full.edges.length, full.actionsSign], [2, 2, next.actionsSign]);
    await similar(ben, pid, { network: 'changes' }); await similar(ben, pid, { network: 'changes' });
    same('similarToMe is not kept', [asked(pid), await results.countDocuments({ projectId: pid })], [4, 1]);

    // (dora is never mentioned: a mention is found by the username of now, so it would change the actions)
    await db.collection('users').updateOne({ _id: dora.id }, { $set: { username: 'new' + dora.username } });
    dora.username = 'new' + dora.username; usernames.add(dora.username);
    const nameOf = async id => (await network(ben, pid, options)).result.people.find(p => p.id === id).username;
    same('a changed username, from the kept result', [await nameOf(dora.id), asked(pid)], [dora.username, 4]);
    const gone = await signIn('gone' + t, true);
    const p2 = await project(gone);
    await network(anna, p2);
    await admin.ok('deleteUser', gone.id);
    const after = (await network(anna, p2)).result;
    same('a deleted account stays, without a username, from the kept result', [after.people.find(p => p.id === gone.id), asked(p2)], [{ id: gone.id, username: null }, 1]);
  }
  {
    const pid = await project(ben, carla, dora);
    const readers = [anna, ben, carla, admin];
    const resolution = n => ({ resolution: n, edges: false });
    for (let n = 1; n <= 10; n++) await network(readers[n % 4], pid, resolution(n));
    await network(anna, pid, resolution(1));
    await network(ben, pid, resolution(0.5));
    const kept = (await results.find({ projectId: pid }).toArray()).map(r => JSON.parse(r.options).resolution).sort((a, b) => a - b);
    same('10 results for a project, the last ones used', [asked(pid), kept], [11, [0.5, 1, 3, 4, 5, 6, 7, 8, 9, 10]]);
    service.version = '2';
    await network(carla, pid, resolution(0.7));
    service.version = '1';
    same('another version of the service: the older results go away', (await results.find({ projectId: pid }).toArray()).map(r => JSON.parse(r.options).resolution), [0.7]);
  }
  {
    const pid = await project(ben);
    // Its random text can't be compressed under 16 MB
    service.modes.set(pid, changed(a => { a.edges = [1, 2, 3].map(() => ({ id: 'answered/' + crypto.randomBytes(5.5e6).toString('base64') + '/person:' + a.nodes[0].id, source: a.nodes[1].id, target: a.nodes[0].id, directed: true, network: 'discussions', interaction: 'mentioned', date: '' })); }));
    const { result, error } = await network(ben, pid, { edges: false });
    same('too large to be kept: it still gets its answer', [error, result && result.nodes.length, await results.countDocuments({ projectId: pid })], [undefined, 2, 0]);
  }

  // ================================================================ at the same moment
  {
    const pid = await project(ben, carla, dora);
    service.modes.set(pid, 'later');
    const both = await Promise.all([network(anna, pid), network(ben, pid), network(ben, pid)]);
    same('two people (and one of them twice) at the same moment: one calculation, the same answer', [asked(pid), both[1].result, both[2].result], [1, both[0].result, both[0].result]);
    const alone = async calls => { const from = service.now; service.most = from; await Promise.all(calls); return service.most - from; };
    const one = await alone([network(carla, pid, { networks: ['changes'] }), network(carla, pid, { networks: ['discussions'] }), similar(carla, pid, { network: 'changes' })]);
    same('three different calculations of one person: one at a time', [one, asked(pid)], [1, 4]);
    same('... of two people: together', await alone([network(anna, pid, { measures: ['degree'] }), network(ben, pid, { measures: ['community'] })]), 2);

    const [leaving, deleted] = [await project(ben), await newProject(ben)];
    service.modes.set(leaving, 'later'); service.modes.set(deleted, 'later');
    const waiting = [network(ben, leaving), network(anna, deleted)];
    await sleep(700);
    await invite(leaving); await anna.ok('deleteProject', deleted);
    same('no longer invited, or the project deleted, during the calculation', (await Promise.all(waiting)).map(r => r.error), ['not-authorized', 'not-authorized']);
    same('... and nothing is kept of a deleted project', await results.countDocuments({ projectId: deleted }), 0);
  }

  // ================================================================ wrong answers and errors
  const readers = [ben, carla, admin, dora]; let turn = 0;
  const reader = () => readers[turn++ % readers.length];
  const [empty, older] = [await project(ben, carla, dora), await project(ben, carla, dora)];
  const kept = (await network(dora, older)).result;
  await anna.say(older + '-project', 'new');
  const broken = async (what, mode, why) => {
    for (const pid of [empty, older]) service.modes.set(pid, mode);
    const r = await network(reader(), empty);
    same(what + ', without an older result: one error', [r.error, r.why, Object.keys(r.whole || {}).sort()], ['no-network', why, ['details', 'error', 'errorType', 'isClientSafe', 'message', 'reason']]);
    same(what + ', with an older result: it, and it says it is old', (await network(reader(), older)).result, { ...kept, old: true });
  };
  await broken('503', 503, 'too-long');
  await broken('500', 500, 'not-there');
  await broken('422', 422, 'not-there');
  await broken('413', 413, 'too-large');
  await broken('the connection breaks', 'broken', 'not-there');
  await broken('not JSON', 'text', 'not-there');
  for (const name of Object.keys(WRONG)) {
    service.modes.set(empty, WRONG[name]);
    same('a wrong answer (' + name + ')', failed(await network(reader(), empty)), ['no-network', 'not-there']);
  }
  same('... and nothing of it is kept', await results.countDocuments({ projectId: empty }), 0);
  service.modes.set(empty, 503);
  same('similarToMe has the same error', failed(await similar(ben, empty, { network: 'changes' })), ['no-network', 'too-long']);

  // ================================================================ slow: the end
  {
    const { without, withOld, results: [a, b, c, d] } = await slow;
    const seconds = r => r.seconds > 64 && r.seconds < 72;
    check('slow, without an older result: too-long after 65 seconds', a.error === 'no-network' && a.why === 'too-long' && seconds(a), [a.why, a.seconds]);
    check('slow, with an older result: it, and it says it is old', b.result && b.result.old === true && seconds(b), [b.error, b.seconds]);
    same('slow: an admin who is not in the network does not wait', c.result, { people: {} });
    check('the second calculation of the same person: too-long after 60 seconds, and the service is not asked', d.why === 'too-long' && d.seconds > 59 && d.seconds < 64 && asked(without) === 1, [d.why, d.seconds, asked(without)]);
    service.modes.delete(without); service.modes.delete(withOld);
    check('... then the service is quick again', !!(await network(eva, without)).result && (await network(finn, withOld)).result.old === false);
  }

  // ================================================================ off, and back
  await stop();
  for (const pid of [empty, older]) service.modes.delete(pid);
  same('off, without an older result', failed(await network(dora, empty)), ['no-network', 'not-there']);
  same('off, with an older result', (await network(dora, older)).result, { ...kept, old: true });
  same('off: similarToMe', failed(await similar(dora, empty, { network: 'changes' })), ['no-network', 'not-there']);
  const offProject = await newProject(ben);
  await anna.say(offProject + '-project', 'the app works');
  await anna.ok('deleteProject', offProject);
  check('off: the app works (a new project, an invitation, a message, deleted)', true);
  await listen();
  const back = [(await network(dora, empty)).result, (await network(dora, older)).result];
  check('the service comes back: a new result, not old', back[0] && back[1] && !back[0].old && !back[1].old && back[1].actionsSign !== kept.actionsSign, back);

  // ================================================================ nothing private
  const secret = (await db.collection('serverSecrets').findOne({ _id: 'actionCodes' })).secret;
  const CODE = /P[0-9a-f]{16}/;
  const leaks = (text, words) => words.filter(w => text.toLowerCase().includes(String(w).toLowerCase()));
  {
    const own = new Set(projects);
    const documents = await results.find({ projectId: { $in: projects } }).toArray();
    const keptTexts = documents.map(({ answer, ...rest }) => JSON.stringify(rest) + zlib.gunzipSync(answer.buffer));
    const sent = service.requests.filter(r => own.has(r.project)).map(r => r.body);
    const people = [...userIds, ...usernames, TEXT, secret, '@'];
    same('nothing about a person in what the service receives (' + sent.length + ' requests)', sent.flatMap(text => leaks(text, people)), []);
    same('... nor in the kept results (' + keptTexts.length + ')', keptTexts.flatMap(text => leaks(text, people)), []);
    check('... they have codes', sent.every(text => CODE.test(text)) && keptTexts.every(text => CODE.test(text)));
    const texts = answers.map(a => JSON.stringify(a));
    same('no e-mail, text, secret or error of the service in the answers (' + texts.length + ')', texts.flatMap(text => leaks(text, ['@', TEXT, secret, ERROR_TEXT, '"actions"', '"verb"'])), []);
    check('... and no code', !texts.some(text => CODE.test(text)));
  }
  {
    const c = await signIn(adminUser);
    for (const name of ['projects', 'myprojects', 'usersList', 'adminUsers', 'settings', 'adminSettings', 'discussions', 'projectstats', 'invitedUsersToProjects']) await c.sub(name);
    check('the kept results are never published, not even to an admin', c.received.has('projects') && !c.received.has('networkResults'), [...c.received]);
    const writes = [];
    for (const [op, ...args] of [['insert', { _id: 'x' }], ['update', { _id: 'x' }, { $set: { a: 1 } }], ['remove', { _id: 'x' }]]) writes.push((await c.call('/networkResults/' + op, ...args)).error);
    check('... nor written by a client', writes.every(e => e === 403 || e === 404), writes);
    c.close();
  }

  // ================================================================ too many requests
  {
    const calls = await Promise.all(Array.from({ length: 31 }, () => outsider.call('projectNetwork', p1)));
    same('31 calls of one person in a minute: the last one is refused', [calls.filter(r => r.error === 'not-authorized').length, calls[30].error], [30, 'too-many-requests']);
    same('... not their calls of the other method, nor the calls of another person', [(await similar(outsider, p1, { network: 'changes' })).error, (await network(dora, p1)).error], ['not-authorized', undefined]);
  }

  // ================================================================ deleting a project
  check('before: there are kept results', await results.countDocuments({ projectId: { $in: projects } }) > 5);
  for (const pid of projects) await admin.ok('deleteProject', pid);
  same('deleteProject removes them', await results.countDocuments({ projectId: { $in: projects } }), 0);

  if (log) {
    const lines = fs.readFileSync(log).subarray(logStart).toString().split('\n').filter(l => /Analysis service|network/i.test(l));
    check('the log says the reasons (' + lines.length + ' lines), and never an id, a code or the text of an error', lines.length > 10 &&
      !lines.some(l => CODE.test(l) || leaks(l, [...userIds, ...usernames, ...projects, ERROR_TEXT, secret, 'fetch failed']).length), [...new Set(lines)]);
    console.log('     ' + [...new Set(lines.map(l => l.replace(/^.*?Analysis/, 'Analysis').trim()))].join('; '));
  }
  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
