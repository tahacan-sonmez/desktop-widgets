//
// Widget panosu penceresi: tam ekran, şeffaf, masaüstü katmanına çivilenmiş
// bir WebKit görünümü.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gdk from 'gi://Gdk?version=4.0';
import Gtk from 'gi://Gtk?version=4.0';
import GObject from 'gi://GObject';
import WebKit from 'gi://WebKit?version=6.0';

import { Bridge, bridgeClientScript } from './bridge.js';
import { pinToDesktop } from './x11.js';
import { registerProviders } from './providers/index.js';

/** src/window.js -> proje kökü */
function projectRoot() {
    const thisFile = Gio.File.new_for_uri(import.meta.url);
    return thisFile.get_parent().get_parent();
}

export const WidgetBoardWindow = GObject.registerClass(
class WidgetBoardWindow extends Gtk.ApplicationWindow {
    _init(application) {
        super._init({
            application,
            title: 'Masaüstü Widget\'ları',
            decorated: false,
            resizable: false,
        });

        this.add_css_class('widget-board');
        this._applyTransparency();
        this._sizeToMonitor();

        this._bridge = new Bridge();
        this._webView = this._buildWebView();
        this._bridge.setWebView(this._webView);
        registerProviders(this._bridge, this);

        this.set_child(this._webView);

        // Yüzey ancak realize sonrası var olur; XID'yi o an alabiliriz.
        this.connect('realize', () => {
            // Mutter özellikleri işleyene kadar bir tur bekle.
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                pinToDesktop(this.get_surface());
                return GLib.SOURCE_REMOVE;
            });
        });

        const index = projectRoot().get_child('web').get_child('index.html');
        this._webView.load_uri(index.get_uri());
    }

    _applyTransparency() {
        const css = new Gtk.CssProvider();
        css.load_from_string(`
            window.widget-board,
            window.widget-board > * {
                background: transparent;
                box-shadow: none;
            }
        `);
        Gtk.StyleContext.add_provider_for_display(
            Gdk.Display.get_default(),
            css,
            Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        );
    }

    _sizeToMonitor() {
        const display = Gdk.Display.get_default();
        const monitors = display.get_monitors();
        const monitor = monitors.get_n_items() > 0 ? monitors.get_item(0) : null;
        const geo = monitor ? monitor.get_geometry() : { width: 1920, height: 1080 };
        this.set_default_size(geo.width, geo.height);
    }

    _buildWebView() {
        const ucm = new WebKit.UserContentManager();
        this._bridge.attach(ucm);

        ucm.add_script(WebKit.UserScript.new(
            bridgeClientScript(),
            WebKit.UserContentInjectedFrames.TOP_FRAME,
            WebKit.UserScriptInjectionTime.START,
            null,
            null
        ));

        const settings = new WebKit.Settings({
            enable_developer_extras: true,
            enable_write_console_messages_to_stdout: true,
            allow_file_access_from_file_urls: true,
            allow_universal_access_from_file_urls: true,
            enable_smooth_scrolling: true,
            javascript_can_access_clipboard: true,
            // Masaüstü widget'ı — bunlara gerek yok, kapatınca daha hafif.
            enable_back_forward_navigation_gestures: false,
        });

        const webView = new WebKit.WebView({
            user_content_manager: ucm,
            settings,
            hexpand: true,
            vexpand: true,
        });

        // Duvar kâğıdının görünmesi için tuval tamamen şeffaf.
        webView.set_background_color(new Gdk.RGBA({ red: 0, green: 0, blue: 0, alpha: 0 }));

        // WebKit'in kendi sağ tık menüsü masaüstünde istenmez.
        webView.connect('context-menu', () => true);

        return webView;
    }

    reload() {
        this._webView.reload_bypass_cache();
    }

    get bridge() {
        return this._bridge;
    }
});
