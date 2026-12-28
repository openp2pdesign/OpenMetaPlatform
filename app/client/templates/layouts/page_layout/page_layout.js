Template.PageLayout.events({
    'click .omp-shell-signout': () => Meteor.logout(() => Router.go('/'))
});
