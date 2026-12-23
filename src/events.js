/* Lets one part of the app say that something happened without knowing who cares. main.js connects the two ends. */
const handlers = {};

export const on = (name, handler) => (handlers[name] ??= []).push(handler);

export const emit = (name, data) => handlers[name]?.forEach((handler) => handler(data));
