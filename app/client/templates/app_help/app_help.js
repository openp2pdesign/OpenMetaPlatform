// The platform's help, for a product without its own (pages.help)
import { Template } from 'meteor/templating';

const CONTENTS = [
    { id: 'help-projects', title: 'look_projects' },
    { id: 'help-actions', title: 'help_actions' },
    { id: 'help-who', title: 'help_who' },
    { id: 'help-more', title: 'help_more' }
];
const ACTIONS = [
    { class: 'omp-help-edit', icon: 'ti ti-pencil', title: 'edit', text: 'help_edit_text' },
    { class: 'omp-help-discuss', icon: 'ti ti-message', title: 'help_discuss', text: 'platform_help_discussions' },
    { class: 'omp-group-open', icon: 'ti ti-history', title: 'help_versions', text: 'platform_help_versions' },
    { class: 'omp-group-open', icon: 'ti ti-lock-open', title: 'help_open', text: 'help_open_text' }
];
const WHO = [
    { what: 'help_who_project', who: 'help_who_project_text' },
    { what: 'help_who_name', who: 'help_who_name_text' },
    { what: 'help_who_email', who: 'help_who_email_text' }
];

Template.AppHelp.helpers({
    contents: () => CONTENTS,
    actions: () => ACTIONS,
    who: () => WHO
});

Template.AppHelp.events({
    // The page scrolls inside <main>, not the window: to the title, which
    // takes the focus
    'click .omp-help-contents a': function(event, instance) {
        event.preventDefault();
        const title = instance.find(event.currentTarget.getAttribute('href'));
        title.scrollIntoView();
        title.focus({ preventScroll: true });
    }
});
