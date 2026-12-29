// Sign in, create an account, ask for a new password, choose it. The form is
// the platform's; the accounts are Meteor's (accounts-password), and an
// account is made by the method of useraccounts (ATCreateUserServer), which
// checks the fields of lib/accounts.js on the server.
import { Meteor } from 'meteor/meteor';
import { Accounts } from 'meteor/accounts-base';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { ReactiveDict } from 'meteor/reactive-dict';
import { Tracker } from 'meteor/tracker';
import { i18n } from 'meteor/universe:i18n';
import { normalizeUsername } from '../../../lib/normalize_username.js';
import { passwordMinLength } from '../../../lib/accounts.js';

const FIELDS = {
    username_and_email: { label: 'account_username_or_email', type: 'text', autocomplete: 'username', fix: normalizeUsername },
    firstName: { label: 'name', type: 'text', autocomplete: 'given-name', half: true },
    lastName: { label: 'surname', type: 'text', autocomplete: 'family-name', half: true },
    username: { label: 'username', type: 'text', autocomplete: 'username', fix: normalizeUsername, help: 'account_help_username' },
    email: { label: 'account_email', type: 'email', autocomplete: 'email', fix: value => value.toLowerCase(), help: 'account_help_email' },
    password: { label: 'password', type: 'password', help: 'account_help_password' }
};
const SIGN_IN = { id: 'at-signIn', mode: 'signIn', text: 'account_back' };
const MODES = {
    signIn: {
        title: 'account_sign_in', button: 'account_sign_in', password: true,
        fields: ['username_and_email', 'password'],
        links: [
            { id: 'at-signUp', mode: 'signUp', before: 'account_new_here', text: 'account_create' },
            { id: 'at-forgotPwd', mode: 'forgot', text: 'account_forgot' }
        ]
    },
    signUp: {
        title: 'account_create', button: 'account_create_button', password: true, terms: true,
        fields: ['firstName', 'lastName', 'username', 'email', 'password'],
        links: [{ ...SIGN_IN, before: 'account_have_one', text: 'account_sign_in' }]
    },
    forgot: { title: 'account_new_password', button: 'account_send_link', fields: ['email'], links: [SIGN_IN] },
    sent: { title: 'account_sent', links: [SIGN_IN] },
    reset: { title: 'account_reset', button: 'account_reset_button', password: true, fields: ['password'], links: [SIGN_IN] }
};

// The link in the e-mail ("I forgot my password"): Meteor gives its token,
// and waits for done() before it signs in by itself again
const resetLink = new ReactiveVar(null);
Accounts.onResetPasswordLink(function(token, done) {
    resetLink.set({ token: token, done: done });
    Meteor.startup(() => Router.go('Login'));
});
const closeResetLink = function() {
    const link = Tracker.nonreactive(() => resetLink.get());
    if (!link) return;
    resetLink.set(null);
    link.done();
};

// What is wrong with a value, or null. Only a new password has a length: an
// old one may be shorter
const problemWith = function(mode, id, value) {
    if (!value.trim()) return i18n.__('account_write_' + id);
    if (id === 'email' && !validateEmail(value)) return i18n.__('account_write_email');
    if (id === 'password' && mode !== 'signIn' && value.length < passwordMinLength) return i18n.__('account_short_password', { number: passwordMinLength });
    return null;
};

Template.Login.onCreated(function() {
    this.mode = new ReactiveVar('signIn');
    this.problems = new ReactiveDict();
    this.error = new ReactiveVar(null);
    this.seen = new ReactiveVar(false);
    this.busy = new ReactiveVar(false);
    this.email = '';
    this.turn = {};
    this.setMode = mode => {
        // An answer that is still on its way is about the form before (isNow)
        this.turn = {};
        // The password never stays when the form changes
        this.findAll('#at-field-password').forEach(input => { input.value = ''; });
        this.problems.clear();
        this.error.set(null);
        this.seen.set(false);
        this.busy.set(false);
        this.mode.set(mode);
        Tracker.afterFlush(() => this.focusFirst());
    };
    this.focusFirst = () => {
        const first = this.view.isRendered && this.find('#at-pwd-form input');
        if (first) first.focus({ preventScroll: true });
    };
    this.read = id => {
        const input = this.find('#at-field-' + id);
        const { fix } = FIELDS[id];
        const value = id === 'password' ? input.value : (fix || String)(input.value.trim());
        if (value !== input.value) input.value = value;
        return value;
    };
    // For what waits for the server: whether its answer is still about this form
    this.isNow = () => {
        const { turn } = this;
        return () => this.turn === turn;
    };
    this.failed = (error, text) => {
        this.busy.set(false);
        this.error.set(text || i18n.__('account_error', { reason: error.reason || error.message }));
    };
});
Template.Login.onRendered(function() {
    this.autorun(() => {
        if (resetLink.get()) Tracker.nonreactive(() => this.setMode('reset'));
    });
    this.focusFirst();
});
Template.Login.onDestroyed(closeResetLink);

Template.Login.helpers({
    mode: () => MODES[Template.instance().mode.get()],
    intro: function() {
        const instance = Template.instance();
        const mode = instance.mode.get();
        return mode === 'forgot' ? i18n.__('account_new_password_text') :
            mode === 'sent' ? i18n.__('account_sent_text', { email: instance.email }) : null;
    },
    error: () => Template.instance().error.get(),
    busy: () => String(Template.instance().busy.get()),
    seen: () => Template.instance().seen.get(),
    fields: function() {
        const { mode, problems, seen } = Template.instance();
        const now = mode.get();
        return MODES[now].fields.map(function(id) {
            const field = FIELDS[id];
            const problem = problems.get(id);
            const help = field.help && now !== 'signIn' && !(id === 'email' && now === 'forgot');
            return {
                _id: id,
                label: field.label,
                half: field.half,
                type: id === 'password' && seen.get() ? 'text' : field.type,
                autocomplete: id === 'password' ? (now === 'signIn' ? 'current-password' : 'new-password') : field.autocomplete,
                invalid: problem ? 'true' : null,
                text: problem || (help ? i18n.__(field.help, { number: passwordMinLength }) : '')
            };
        });
    }
});

// Signed in: the page of the projects (the route does it: lib/routes.js)
const signIn = (user, password) => new Promise((resolve, reject) => Meteor.loginWithPassword(user, password, error => error ? reject(error) : resolve()));

// (isNow: see onCreated)
const SUBMIT = {
    signIn: (instance, values, isNow) => signIn(values.username_and_email, values.password)
        .catch(error => isNow() && instance.failed(error, error.error === 403 ? i18n.__('account_wrong') : null)),
    signUp: async function(instance, values, isNow) {
        const { username, email, password, firstName, lastName } = values;
        try {
            await Meteor.callAsync('ATCreateUserServer', {
                username: username,
                email: email,
                password: Accounts._hashPassword(password),
                profile: { firstName: firstName, lastName: lastName }
            });
            await signIn({ email: email }, password);
        } catch (error) {
            // Meteor does not say why it refuses (403): a username is asked for, an e-mail stays a guess
            const taken = error.error === 403 && await Meteor.callAsync('userExists', username).catch(() => false);
            if (!isNow()) return;
            if (taken) instance.problems.set('username', i18n.__('account_username_taken'));
            instance.failed(error, error.error === 403 && !taken ? i18n.__('account_not_made') : null);
            if (taken) instance.error.set(null);
        }
    },
    forgot: (instance, { email }, isNow) => Accounts.forgotPassword({ email: email }, function(error) {
        if (!isNow()) return;
        // No account with this e-mail (403): the same answer as with one, so that nobody learns who has an account
        if (error && error.error !== 403) instance.failed(error);
        else {
            instance.email = email;
            instance.setMode('sent');
        }
    }),
    reset: (instance, { password }, isNow) => Accounts.resetPassword(resetLink.get().token, password, function(error) {
        if (!error) closeResetLink();
        else if (isNow()) instance.failed(error, error.error === 403 ? i18n.__('account_link_old') : null);
    })
};

Template.Login.events({
    'click [data-mode]': function(event, instance) {
        closeResetLink();
        instance.setMode(event.currentTarget.getAttribute('data-mode'));
    },
    'change .omp-login-see': (event, instance) => instance.seen.set(event.currentTarget.checked),
    'input .omp-field input': function(event, instance) {
        instance.problems.set(event.currentTarget.name, null);
        instance.error.set(null);
    },
    // A new account: each field is checked when it is left, if something is in it
    'focusout .omp-field input': function(event, instance) {
        const id = event.currentTarget.name;
        const mode = instance.mode.get();
        if (mode !== 'signUp' || !event.currentTarget.value) return;
        const value = instance.read(id);
        const problem = problemWith(mode, id, value);
        instance.problems.set(id, problem);
        if (id !== 'username' || problem) return;
        Meteor.callAsync('userExists', value).then(function(exists) {
            const input = instance.find('#at-field-username');
            if (exists && input && input.value === value) instance.problems.set('username', i18n.__('account_username_taken'));
        }, () => {});
    },
    'submit #at-pwd-form': function(event, instance) {
        event.preventDefault();
        if (instance.busy.get()) return;
        const mode = instance.mode.get();
        const values = {};
        const wrong = MODES[mode].fields.filter(function(id) {
            values[id] = instance.read(id);
            const problem = problemWith(mode, id, values[id]);
            instance.problems.set(id, problem);
            return problem;
        });
        instance.error.set(null);
        if (wrong.length) {
            instance.find('#at-field-' + wrong[0]).focus();
            return;
        }
        instance.busy.set(true);
        SUBMIT[mode](instance, values, instance.isNow());
    }
});
