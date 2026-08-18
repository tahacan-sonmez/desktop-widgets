#!/usr/bin/env -S gjs -m
//
// desktop-widgets — macOS tarzı HTML/CSS masaüstü widget panosu
// GJS + GTK4 + WebKitGTK 6.0, GNOME 50 / Wayland (XWayland katmanı üzerinden)
//

import GLib from 'gi://GLib';
import GLibUnix from 'gi://GLibUnix?version=2.0';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';
import System from 'system';

import { WidgetBoardWindow } from './window.js';

const APP_ID = 'org.taha.DesktopWidgets';
const SIGINT = 2;
const SIGTERM = 15;

const app = new Gtk.Application({
    application_id: APP_ID,
    flags: Gio.ApplicationFlags.HANDLES_COMMAND_LINE,
});

let window_ = null;

app.connect('activate', () => {
    if (!window_) {
        window_ = new WidgetBoardWindow(app);
        window_.connect('destroy', () => { window_ = null; });
    }
    window_.present();
});

app.connect('command-line', (_app, cmdline) => {
    const argv = cmdline.get_arguments();
    app.activate();
    if (argv.includes('--reload') && window_)
        window_.reload();
    cmdline.set_exit_status(0);
    return 0;
});

for (const sig of [SIGINT, SIGTERM]) {
    GLibUnix.signal_add(GLib.PRIORITY_DEFAULT, sig, () => {
        app.quit();
        return GLib.SOURCE_REMOVE;
    });
}

System.exit(app.run([System.programInvocationName, ...System.programArgs]));
