// The two parts of the section "Open source" (open_source.html)
import { Template } from 'meteor/templating';
import { currentProject } from '/client/lib/current_project.js';

// The platform's repository
const REPOSITORY = 'https://github.com/openp2pdesign/OpenMetaPlatform';
const LINKS = [
    { label: 'open_fork', icon: 'ti ti-git-fork', url: REPOSITORY + '/fork' },
    { label: 'open_join', icon: 'ti ti-git-pull-request', url: REPOSITORY },
    { label: 'open_issues', icon: 'ti ti-circle-dot', url: REPOSITORY + '/issues' }
];

const helpers = {
    // { title, url }, only with a web address
    licence: function() {
        const { license } = currentProject() || {};
        return license && /^https?:\/\//.test(license.url) ? license : null;
    },
    links: () => LINKS
};
Template.ShellOpenProject.helpers(helpers);
Template.ShellOpenPlatform.helpers(helpers);
Template.ShellOpenTabs.helpers(helpers);
