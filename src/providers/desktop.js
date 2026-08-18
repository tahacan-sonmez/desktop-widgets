//
// Masaüstü entegrasyonu: bağlantı/uygulama açma, pano kontrolü.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gdk from 'gi://Gdk?version=4.0';
import Gtk from 'gi://Gtk?version=4.0';

/** Bir URI'yi kullanıcının varsayılan uygulamasıyla açar. */
export function openUri({ uri } = {}) {
    if (!uri)
        throw new Error('uri gerekli');

    // Yalnızca güvenli şemalar — widget içeriği rastgele komut çalıştıramasın.
    const scheme = GLib.uri_parse_scheme(uri);
    const allowed = ['http', 'https', 'mailto', 'file'];
    if (!allowed.includes(scheme))
        throw new Error(`İzin verilmeyen şema: ${scheme}`);

    Gio.AppInfo.launch_default_for_uri(uri, null);
    return { ok: true };
}

/**
 * Bir uygulama simgesinin dosya yolunu çözer.
 *
 * MPRIS oynatıcıları albüm kapağı vermediğinde (tarayıcılar çoğu zaman
 * vermez) "Şu An Çalıyor" widget'ı bunun yerine uygulamanın simgesini
 * gösteriyor. Bulunamazsa null döner ve web tarafı kendi yedeğine düşer.
 */
export function appIcon({ id, name } = {}) {
    const display = Gdk.Display.get_default();
    if (!display)
        return null;

    const theme = Gtk.IconTheme.get_for_display(display);
    const candidates = [];

    if (id) {
        const app = Gio.DesktopAppInfo.new(id.endsWith('.desktop') ? id : `${id}.desktop`);
        const icon = app ? app.get_icon() : null;
        if (icon instanceof Gio.ThemedIcon)
            candidates.push(...icon.get_names());
        else if (icon instanceof Gio.FileIcon)
            return icon.get_file().get_uri();
    }
    if (name)
        candidates.push(name, name.toLowerCase());

    for (const candidate of candidates) {
        if (!theme.has_icon(candidate))
            continue;
        const paintable = theme.lookup_icon(
            candidate, null, 128, 1,
            Gtk.TextDirection.NONE, Gtk.IconLookupFlags.PRELOAD
        );
        const file = paintable ? paintable.get_file() : null;
        if (file)
            return file.get_uri();
    }
    return null;
}

/** .desktop kimliğiyle uygulama başlatır (ör. "org.gnome.Nautilus.desktop"). */
export function launchApp({ id } = {}) {
    const app = Gio.DesktopAppInfo.new(id);
    if (!app)
        throw new Error(`Uygulama bulunamadı: ${id}`);
    app.launch([], null);
    return { ok: true };
}

/** GSettings şemasını güvenle açar; şema yoksa null döner. */
function settings(schemaId) {
    try {
        const source = Gio.SettingsSchemaSource.get_default();
        return source && source.lookup(schemaId, true)
            ? new Gio.Settings({ schema_id: schemaId })
            : null;
    } catch {
        return null;
    }
}

// GNOME'un duvar kâğıdı yerleşim kipi -> CSS background-size
const PICTURE_SIZE = {
    zoom: 'cover',
    spanned: 'cover',
    scaled: 'contain',
    centered: 'auto',
    stretched: '100% 100%',
    wallpaper: 'auto',
};

/**
 * Duvar kâğıdı ve tema tercihi.
 *
 * Duvar kâğıdı web tarafına veriliyor çünkü gerçek buzlu cam etkisi ancak
 * bulanıklaştırılacak görüntü sayfanın içinde çizilirse mümkün — WebKit
 * kendi yüzeyinin arkasındaki masaüstünü göremez.
 */
export function appearance() {
    const background = settings('org.gnome.desktop.background');
    const iface = settings('org.gnome.desktop.interface');

    const scheme = iface ? iface.get_string('color-scheme') : 'default';
    const dark = scheme === 'prefer-dark';

    let uri = null;
    let size = 'cover';

    if (background) {
        const darkUri = background.get_string('picture-uri-dark');
        const lightUri = background.get_string('picture-uri');
        uri = (dark && darkUri) ? darkUri : (lightUri || darkUri);
        size = PICTURE_SIZE[background.get_string('picture-options')] ?? 'cover';
    }

    return {
        wallpaper: uri || null,
        wallpaperSize: size,
        // 'default' | 'prefer-dark' | 'prefer-light'
        colorScheme: scheme,
        theme: dark ? 'dark' : scheme === 'prefer-light' ? 'light' : null,
    };
}

/** Duvar kâğıdı veya tema değişince web tarafını haberdar eder. */
export function watchAppearance(bridge) {
    for (const schemaId of ['org.gnome.desktop.background', 'org.gnome.desktop.interface']) {
        const store = settings(schemaId);
        if (!store)
            continue;
        // Referansın canlı kalması için bridge üzerinde tutuluyor; aksi hâlde
        // çöp toplayıcı Settings nesnesini alıp sinyali sessizce koparıyor.
        (bridge._settingsRefs ??= []).push(store);
        store.connect('changed', () => bridge.emit('desktop.appearance', appearance()));
    }
}

/**
 * Panellerin dışında kalan kullanılabilir masaüstü alanı (_NET_WORKAREA).
 *
 * Pencere masaüstü tipinde olduğu için Mutter onu ekranın tepesine
 * yerleştiriyor; üst panelin altında kalan şerit widget'ları örtüyordu.
 * Buradan gelen y değeri panonun üst kenar boşluğuna ekleniyor.
 */
export function workArea() {
    const fallback = { x: 0, y: 0, width: 0, height: 0 };
    try {
        const [ok, stdout] = GLib.spawn_sync(
            null, ['xprop', '-root', '_NET_WORKAREA'], null,
            GLib.SpawnFlags.SEARCH_PATH, null
        );
        if (!ok)
            return fallback;

        const text = new TextDecoder().decode(stdout);
        const numbers = (text.split('=')[1] ?? '')
            .split(',')
            .map(part => Number(part.trim()))
            .filter(Number.isFinite);

        if (numbers.length < 4)
            return fallback;

        // Birden çok masaüstü varsa dörderli gruplar hâlinde gelir; ilki yeterli.
        const [x, y, width, height] = numbers;
        return { x, y, width, height };
    } catch {
        return fallback;
    }
}

/** Pano yerleşimini kurarken web tarafının bilmesi gereken ekran ölçüleri. */
export function screen() {
    return {
        scale: 1,
        locale: GLib.get_language_names()[0] ?? 'tr_TR',
        timezone: GLib.getenv('TZ') ?? null,
        workArea: workArea(),
    };
}

export function makeControls(window) {
    return {
        reload() {
            window.reload();
            return { ok: true };
        },
        quit() {
            window.get_application().quit();
            return { ok: true };
        },
    };
}
