import { EventEmitter } from 'node:events';

/**
 * Lets windows ask the app for things (a new window, quitting) without importing
 * the window manager, and lets the manager hear about window changes.
 *
 * Events: 'open-window' (WindowOptions), 'quit', 'changed' (ShellWindow),
 * 'focused' (ShellWindow), 'closed' (ShellWindow), 'private-session' (Session).
 */
export const windowEvents = new EventEmitter();
