import { tabTooltips } from '../../../lib/tab_tooltips.js';
// Import Moment
import moment from 'moment';
// Diff
let diff = require('deep-diff');
// Import collections
import { Projects } from '../../../../lib/collections/projects.js';
import { Settings } from '../../../../lib/collections/settings.js';
// What the product draws on the project page
import { projectPage } from '../../../product.js';
import { currentProjectId, setCurrentProject } from '../../../lib/current_project.js';
import { projectTabs as allTabs, openProjectPage } from './project_page.js';
/*****************************************************************************/
/* ProjectsViz: Event Handlers */
/*****************************************************************************/
Template.ProjectsViz.events({
    'click .html-edit-button': function(event) {
        event.preventDefault();
        // Check the data embedded in the button
        item = event.currentTarget.innerHTML;
        var itemData = $(item).find('[data-mode]')[0].outerHTML;
        var dataFieldMode = $(itemData).data("mode");
        var dataFieldID = $(itemData).data("id");
        if (dataFieldMode == "edit") {
            // Edit button
            Modal.show('EditHtml', function() {
                return {
                    "project": currentProjectId(),
                    "field": dataFieldID,
                    "mode": "edit"
                }
            });
        } else if (dataFieldMode == "discuss") {
            // Set the session variable for the discussion
            Session.set('discussionToShow', currentProjectId() + "-" + dataFieldID);
            // Discuss button
            Modal.show('DiscussHtml', function() {
                return {
                    "project": currentProjectId(),
                    "field": dataFieldID,
                    "mode": "discuss"
                }
            });
        }
    },
});

// The product's events on the project page (its buttons in the visualization)
Template.ProjectsViz.events(projectPage.events);

// All the tabs, the first one open
const projectTabs = allTabs.map(function(tab, index) {
    return Object.assign({}, tab, {
        active: index === 0
    });
});

/*****************************************************************************/
/* ProjectsViz: Helpers */
/*****************************************************************************/
Template.ProjectsViz.helpers({
    data: function() {
        return Projects.findOne({
            '_id': currentProjectId()
        });
    },
    users: function() {
        return this.users;
    },
    projectTabs: function() {
        return projectTabs;
    },
    productPage: function() {
        return projectPage;
    },
});
/*****************************************************************************/
/* ProjectsViz: Lifecycle Hooks */
/*****************************************************************************/
Template.ProjectsViz.onCreated(function() {
    openProjectPage(this);
});

// Draws the edit button of each project field shown on the page (the
// .html-edit-button spans: title, release, description, and the product's,
// e.g. community): an SVG circle with the FontAwesome pencil, carrying the
// data-mode and data-id that the click handler above reads.
const SVG = 'http://www.w3.org/2000/svg';
const svgElement = function(name, attributes, parent) {
    const element = document.createElementNS(SVG, name);
    Object.keys(attributes).forEach(function(key) {
        element.setAttribute(key, attributes[key]);
    });
    parent.appendChild(element);
    return element;
};
const drawFieldButtons = function(instance) {
    instance.findAll('.html-edit-button').forEach(function(span) {
        while (span.firstChild) {
            span.removeChild(span.firstChild);
        }
        const svg = svgElement('svg', { width: '45px', height: '20px' }, span);
        const group = svgElement('g', {}, svg);
        const button = svgElement('g', {
            'class': 'svg-button button-tooltip',
            'data-bs-toggle': 'tooltip',
            'title': 'Edit this',
            'data-mode': 'edit',
            'data-id': span.id.replace('html-edit-button-', '')
        }, group);
        svgElement('circle', { cx: 10, cy: 10, r: 10 }, button);
        const icon = svgElement('text', {
            x: 10,
            y: 10,
            'text-anchor': 'middle',
            'dominant-baseline': 'central',
            style: 'font-family: FontAwesome; font-size: 10px;'
        }, button);
        icon.textContent = '\uf044';
        // Glow on hover, if the page defines the #glow filter
        button.addEventListener('mouseover', function() {
            if (document.getElementById('glow')) {
                button.setAttribute('filter', 'url(#glow)');
            }
        });
        button.addEventListener('mouseout', function() {
            button.removeAttribute('filter');
        });
    });
};

Template.ProjectsViz.onRendered(function() {
    drawFieldButtons(this);
    // Add tooltip to the tabs
    tabTooltips(this, {
        trigger: 'hover',
        placement: 'top'
    });
});

Template.ProjectsViz.onDestroyed(function() {
    setCurrentProject(undefined);
});
