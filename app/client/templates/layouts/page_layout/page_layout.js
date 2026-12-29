import { Template } from 'meteor/templating';

const at = function(name) {
    const { route } = Router.current() || {};
    return !!route && route.getName() === name;
};

Template.PageLayout.helpers({
    at: at,
    current: name => at(name) ? 'page' : null,
    // On a phone, Home has its own large button
    signInClass: () => 'omp:btn' + (at('home') ? ' omp-header-home-page' : '')
});

Template.PageLayout.events({
    'click .omp-shell-signout': () => Meteor.logout(() => Router.go('/'))
});
