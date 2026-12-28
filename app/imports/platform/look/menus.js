// The menus of the new look (<details class="omp-menu">): one open at a time;
// a click elsewhere or on an entry, and Escape, close it. Escape gives the
// focus back to what opened it.
const openMenus = () => [...document.querySelectorAll('.omp-menu[open]')];

document.addEventListener('click', function(event) {
    openMenus().forEach(function(menu) {
        const summary = event.target.closest && event.target.closest('summary');
        if (!summary || summary.parentNode !== menu) menu.open = false;
    });
});
document.addEventListener('keydown', function(event) {
    if (event.key !== 'Escape') return;
    openMenus().forEach(function(menu) {
        menu.open = false;
        menu.querySelector('summary').focus();
    });
});
