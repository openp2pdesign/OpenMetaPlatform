// The client-only part of imports/platform/api.js
export { tabTooltips } from './tab_tooltips.js';
export { inlineDateTimePicker, pickedDate, dateTimeWidget } from './datetimepicker.js';
export { Tables } from './tables.js';
export { currentProject, currentProjectId, selectedItemId } from './current_project.js';
export { editorsOf, whoIsHere, userColor, setEditing, presenceMarkers } from './presence.js';
import './modal.js';
// Modal: Modal.show(templateName, data), Modal.hide() (client/lib/modal.js)
export const Modal = globalThis.Modal;
export { formSession } from './form_session.js';
export { redrawFrom, zoomKeeper } from './redraw.js';
