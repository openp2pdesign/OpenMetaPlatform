// In `meteor run` (development only): starts the UI CSS watcher (scripts/build-ui-css.js --watch), so that a new
// Tailwind/daisyUI class in a template is in client/lib/ui/ui.gen.css without a second command. The watcher stops
// with this server process (it checks every second); a server restart starts a new one (its first build takes well under a second). If it
// fails or stops, it says so here and puts a red banner on every page (client/lib/ui/ui.status.css).
import { Meteor } from 'meteor/meteor';

if (Meteor.isDevelopment && !process.env.OMP_NO_UI_WATCH) {
    const fs = require('fs');
    const path = require('path');
    const { spawn } = require('child_process');
    // The app's folder: the server runs in app/.meteor/local/build/programs/server
    let app = process.cwd();
    while (app !== path.dirname(app) && !fs.existsSync(path.join(app, '.meteor', 'release'))) app = path.dirname(app);
    const script = path.join(app, 'scripts', 'build-ui-css.js');
    if (!fs.existsSync(script)) {
        console.error('ui-css: ERROR: ' + script + ' not found: the UI CSS is not rebuilt');
    } else {
        const watcher = spawn(process.execPath, [script, '--watch'], { cwd: app, stdio: 'inherit' });
        watcher.on('exit', (code, signal) => {
            if (signal || code === 0) return;
            console.error('ui-css: ERROR: the UI CSS watcher stopped (exit ' + code + '): new classes in templates will NOT be styled. ' +
                'Fix the error above, then restart `meteor run` (or run `meteor npm run build-ui-css` in app/).');
        });
    }
}
