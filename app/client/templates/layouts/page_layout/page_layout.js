import { Template } from 'meteor/templating';
import { signOut } from '../../../../lib/return_to.js';

const at = function(name) {
    const { route } = Router.current() || {};
    return !!route && route.getName() === name;
};

Template.PageLayout.helpers({
    at: at,
    // On a phone, Home has its own large button
    signInClass: () => 'omp:btn' + (at('home') ? ' omp-header-home-page' : '')
});

Template.PageLayout.events({
    'click .omp-shell-signout': () => signOut()
});
