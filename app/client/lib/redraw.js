// Redraws a view from reactive data (platform 0.4, docs/platform/REALTIME.md
// 5.5): for a product's D3 views (or any drawing made by code, not by Blaze).
//
//   redrawFrom(templateInstance, {
//       data: () => Projects.findOne(id, { fields: { processes: 1, flows: 1 } }),
//       draw: (data, context) => { ... },   // context: { first, kept, count }
//       keep: () => state,                   // optional: what the user did to the view (zoom, pan, selection)
//       restore: state => { ... }            // optional: put it back after a redraw
//   });
//
// - It draws in the template's own autorun, so it stops when the template
//   is destroyed (the page closes): no redraw loop left behind.
// - It draws again only when data() changes (EJSON.equals): ask data() for
//   the fields the view draws only, so that a version, lastUpdatedAt or
//   another user's presence don't redraw it.
// - Before each redraw (not the first) it calls keep(), and after it
//   restore(kept): the zoom, the pan and the selection stay as the user left
//   them when someone else's edit arrives. context.kept is the same state,
//   for a draw() that prefers to use it directly.
// - zoomKeeper(d3, { listen, target, zoom }) gives keep and restore for a
//   d3-zoom: listen() the selection the zoom behaviour is attached to (it
//   holds the transform of the user's gestures), target() the selection
//   whose transform attribute shows it, zoom() the behaviour (after the
//   draw: the one draw() attached). The platform has no D3: the product
//   passes its own.
//
// redrawStats(): { active, draws }, the redraws running now and the draws
// made since the page loaded (for tests: tests/redraw.js).
import { Tracker } from 'meteor/tracker';
import { EJSON } from 'meteor/ejson';

let active = 0;
let draws = 0;
export const redrawStats = () => ({ active: active, draws: draws });

export const redrawFrom = function(instance, options) {
    if (!instance || typeof instance.autorun !== 'function') throw new Error('redrawFrom: the first argument is a template instance');
    if (typeof options.data !== 'function' || typeof options.draw !== 'function') throw new Error('redrawFrom: data and draw are functions');
    let last;
    let count = 0;
    active++;
    instance.view.onViewDestroyed(function() {
        active--;
    });
    return instance.autorun(function() {
        const data = options.data();
        if (data === undefined) return;
        if (count > 0 && EJSON.equals(data, last)) return;
        // A copy: draw() may change what it is given (and the next change is
        // compared with what was drawn)
        last = EJSON.clone(data);
        Tracker.nonreactive(function() {
            const first = count === 0;
            const kept = !first && options.keep ? options.keep() : undefined;
            count++;
            draws++;
            options.draw(EJSON.clone(data), { first: first, kept: kept, count: count });
            if (!first && options.restore) options.restore(kept);
        });
    });
};

// keep / restore for a d3-zoom (see above)
export const zoomKeeper = function(d3, options) {
    return {
        keep: function() {
            const listen = options.listen();
            const target = options.target();
            return {
                transform: listen && !listen.empty() ? d3.zoomTransform(listen.node()) : null,
                attribute: target && !target.empty() ? target.attr('transform') : null
            };
        },
        restore: function(kept) {
            if (!kept) return;
            const listen = options.listen();
            const target = options.target();
            const zoom = options.zoom();
            if (kept.transform && listen && !listen.empty() && zoom) {
                // The behaviour's own state, for the next gesture (this also
                // sets the target's transform, through the zoom listener)
                listen.call(zoom.transform, kept.transform);
            }
            if (target && !target.empty()) {
                // What the user saw (it may differ from the behaviour's
                // state before the first gesture)
                if (kept.attribute) {
                    target.attr('transform', kept.attribute);
                } else {
                    target.attr('transform', null);
                }
            }
        }
    };
};
