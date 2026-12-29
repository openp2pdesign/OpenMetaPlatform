// The platform's home page, for a product without its own (pages.home)
import { Template } from 'meteor/templating';
import { REPOSITORY } from '/imports/platform/look/repository.js';

const STEPS = [
    { number: 1, title: 'home_make', text: 'home_make_text' },
    { number: 2, title: 'home_invite', text: 'home_invite_text' },
    { number: 3, title: 'home_plan', text: 'home_plan_text' }
];

Template.Home.helpers({
    steps: () => STEPS,
    repository: () => REPOSITORY
});
