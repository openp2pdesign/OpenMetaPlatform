// Platform 0.4: moves each project's `versions` array out of the project
// document into the ProjectVersions collection (one document per version,
// with the project's id), sets versionsCount to the highest number moved, and
// removes the array from the project.
//
// It runs at every startup and does nothing once no project has a `versions`
// field, so it is safe to run twice. A project is moved in two steps (copy the
// versions, then remove the array, conditioned on the array being unchanged):
// if the app stops in between, the next start copies again and skips the
// versions already there (unique projectId + number).
// There is no way back to 0.3 except a backup taken before.
import { Meteor } from 'meteor/meteor';
import { Projects } from '../../lib/collections/projects.js';
import { ProjectVersions } from '../../lib/collections/project_versions.js';

Meteor.startup(async function() {
    const projects = Projects.rawCollection();
    const versions = ProjectVersions.rawCollection();
    await versions.createIndex({ projectId: 1, number: 1 }, { unique: true });
    const cursor = projects.find({ versions: { $exists: true } }, { projection: { versions: 1, versionsCount: 1 } });
    let moved = 0, count = 0;
    for await (const project of cursor) {
        const list = Array.isArray(project.versions) ? project.versions : [];
        if (list.length) {
            const operations = list.map(v => ({
                updateOne: {
                    filter: { projectId: project._id, number: v.number },
                    update: { $setOnInsert: Object.assign({}, v, { projectId: project._id, edits: 1 }) },
                    upsert: true
                }
            }));
            await versions.bulkWrite(operations, { ordered: false });
        }
        const highest = list.reduce((max, v) => Math.max(max, Number(v.number) || 0), 0);
        await projects.updateOne({ _id: project._id, versions: project.versions }, {
            $unset: { versions: '' },
            $max: { versionsCount: highest }
        });
        moved += list.length;
        count++;
    }
    if (count) {
        console.log('Versions migration (platform 0.4): ' + moved + ' versions of ' + count + ' projects moved to the projectVersions collection.');
    }
});
