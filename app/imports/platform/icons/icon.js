// The template OmpIcon (icon.html). The drawings are in tabler.js.
import { Template } from 'meteor/templating';
import { tabler, tablerName } from './tabler.js';

const svg = shapes => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + shapes + '</svg>';

Template.OmpIcon.helpers({
    svg: function() {
        const shapes = tabler[tablerName(this)];
        return shapes ? svg(shapes) : null;
    },
    classes: function() {
        return String(this);
    }
});
