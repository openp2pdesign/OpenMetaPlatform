// The page that someone opened from a link without being signed in: after the
// sign-in they arrive on it (lib/routes.js), and not on the projects. In this
// tab of the browser only. Who signs out left the page: it isn't remembered.
const KEY = 'omp-return-to';
let signingOut = false;

// Called by the pages that need an account (lib/controllers), without one
export const rememberPage = function() {
    if (signingOut) return;
    const { pathname, search, hash } = window.location;
    // (a browser without storage: the projects)
    try { window.sessionStorage.setItem(KEY, pathname + search + hash); } catch (error) { /* nothing */ }
};
// Its address, once; or null
export const takeRememberedPage = function() {
    try {
        const page = window.sessionStorage.getItem(KEY);
        window.sessionStorage.removeItem(KEY);
        return page;
    } catch (error) {
        return null;
    }
};

export const signOut = function() {
    signingOut = true;
    Meteor.logout(function(error) {
        if (!error) {
            Router.go('/');
            Tracker.flush();
        }
        signingOut = false;
    });
};
