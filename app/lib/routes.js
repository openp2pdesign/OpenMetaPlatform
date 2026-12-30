import { Projects } from './collections/projects.js'
import { takeRememberedPage } from './return_to.js';
import { layoutName } from './layout_name.js';
import productInfo from '/imports/product/product.json';

Router.configure({
    // The new look (client/templates/layouts/page_layout)
    layoutTemplate: 'PageLayout',
    loadingTemplate: 'Loading',
    notFoundTemplate: 'NotFound'
});

Router.route('projects/list', {
    name: 'projectsList',
    controller: 'ListController',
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
    // (imports/platform/shell/) instead of MasterLayout and ProjectsViz (the classic page, in Bootstrap)
    ...(layoutName(productInfo) === 'shell' ? { layoutTemplate: 'Shell', template: 'ShellProject' } : { layoutTemplate: 'MasterLayout' })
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
    onBeforeAction: function() {
        if (Meteor.userId()) {
            // The page they came for, or else the projects
            Router.go(takeRememberedPage() || 'projectsList');
        } else {
            this.next();
        }
    }
});
