import { Meteor } from 'meteor/meteor';
import { windowDoes } from '../../../../lib/window.js';

windowDoes('ConfirmProjectDelete', (instance, project) => Meteor.callAsync('deleteProject', project._id));
