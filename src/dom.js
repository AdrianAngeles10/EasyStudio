export const $ = (id) => document.getElementById(id);

export const showStatus = (m) => ($('say').textContent = m);

export const listen = (id, f, ev = 'click') => $(id).addEventListener(ev, f);
