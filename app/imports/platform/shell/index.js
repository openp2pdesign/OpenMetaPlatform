// The shell: the project page's layout for the products that ask for it
// ("layout": "shell" in product.json; loaded by client/shell.js, only then).
// The views on the left, in groups, the open view in the middle, a panel
// (Details, Chat) on the right; a rail and a drawer on a tablet, a bottom bar and
// a bottom sheet on a phone. shell.css is in the UI CSS (scripts/build-ui-css.js).
// The templates first: the scripts import each other.
import './layout.html';
import './details.html';
import './open_source.html';
import './open_source.js';
import './project.html';
import './overview.html';
import './activity.html';
import './layout.js';
import './chat.js';
import './details.js';
import './project.js';
import './leave.js';
import './keyboard.js';
import './overview.js';
import './activity.js';
