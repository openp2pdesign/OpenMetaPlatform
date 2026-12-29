import { Meteor } from 'meteor/meteor';
import { windowDoes } from '../../../lib/window.js';

windowDoes('ConfirmUserDelete', (instance, user) => Meteor.callAsync('deleteUser', user._id));
