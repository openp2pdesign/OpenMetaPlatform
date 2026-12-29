// The small windows of the new look (.omp-window, parts.css): a Bootstrap
// modal, opened from a button or from an entry of a menu.
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { i18n } from 'meteor/universe:i18n';

// When it closes, the focus is back on what opened it, or on the page if that
// is gone (what was deleted)
export const openWindow = function(event, name, data) {
    const menu = event.currentTarget.closest('.omp-menu');
    const opener = menu ? menu.querySelector('summary') : event.currentTarget;
    Modal.show(name, data);
    $('.omp-window').last().one('hidden.bs.modal', () => setTimeout(function() {
        const target = opener.isConnected ? opener : document.querySelector('main');
        if (target) target.focus();
    }));
};

// The template of a window that does one thing: save(instance, data) does it
// (it may be asynchronous) when its form is sent. The window closes when it is
// done; if it fails it stays open and says why ({{error}}).
export const windowDoes = function(name, save) {
    Template[name].onCreated(function() {
        this.error = new ReactiveVar(null);
        this.saving = false;
    });
    Template[name].helpers({ error: () => Template.instance().error.get() });
    Template[name].events({
        'submit form': async function(event, instance) {
            event.preventDefault();
            if (instance.saving) return;
            instance.saving = true;
            instance.error.set(null);
            try {
                await save(instance, this);
                Modal.hide(instance);
            } catch (error) {
                instance.error.set(i18n.__('account_error', { reason: error.reason || error.message }));
            }
            instance.saving = false;
        }
    });
};
