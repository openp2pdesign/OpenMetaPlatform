import { Projects } from './collections/projects.js'
import { layoutName } from './layout_name.js';
import productInfo from '/imports/product/product.json';

Router.configure({
    layoutTemplate: 'MasterLayout',
    loadingTemplate: 'Loading',
    notFoundTemplate: 'NotFound'
});

Router.route('projects/list', {
    name: 'projectsList',
    controller: 'ListController',
    // The new look (client/templates/layouts/page_layout)
    layoutTemplate: 'PageLayout',
    where: 'client'
});

Router.route('projects/:_id', {
    name: 'projectsViz',
    controller: 'VizController',
    data: function(){
        return Projects.findOne({ _id: this.params._id });
    },
    where: 'client',
    // A product with "layout": "shell": the shell's layout and project page
    // (imports/platform/shell/) instead of MasterLayout and ProjectsViz
    ...(layoutName(productInfo) === 'shell' ? { layoutTemplate: 'Shell', template: 'ShellProject' } : {})
});


// Home page
Router.route('/', {
    name: 'home',
    controller: 'HomeController',
    where: 'client'
});

// Admin section
Router.route('admin', {
    name: 'admin',
    controller: 'AdminController',
    where: 'client'
});

// User profile
Router.route('me', {
    name: 'me',
    controller: 'MeController',
    where: 'client'
});

// TOS
Router.route('tos', {
    name: 'TOSPage',
    where: 'client'
});

// Privacy
Router.route('privacy', {
    name: 'PrivacyPage',
    where: 'client'
});

// Help
Router.route('help', {
    name: 'AppHelp',
    where: 'client'
});

// SignIn
Router.route('/login', {
    name: 'Login',
    template: 'Login',
    layoutTemplate: 'MasterLayout',
    onBeforeAction: function() {
        if (Meteor.userId()) {
            Router.go('me');
        } else {
            this.next();
        }
    }
});
