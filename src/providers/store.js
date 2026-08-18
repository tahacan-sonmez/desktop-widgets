//
// Yerel kalıcı depolama — ~/.config/desktop-widgets/*.json
// Notlar, hatırlatıcılar, pano yerleşimi ve ayarlar burada tutulur.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

const decoder = new TextDecoder();
const encoder = new TextEncoder();

function configDir() {
    const dir = GLib.build_filenamev([GLib.get_user_config_dir(), 'desktop-widgets']);
    GLib.mkdir_with_parents(dir, 0o700);
    return dir;
}

/** Dosya adını config dizinine hapseder — web tarafı rastgele yol veremesin. */
function resolve(file) {
    const name = String(file ?? '').replace(/[^A-Za-z0-9._-]/g, '');
    if (!name || name.startsWith('.'))
        throw new Error(`Geçersiz depo adı: ${file}`);
    return GLib.build_filenamev([configDir(), name.endsWith('.json') ? name : `${name}.json`]);
}

export function read({ file, fallback = null } = {}) {
    const path = resolve(file);
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        if (!ok)
            return fallback;
        return JSON.parse(decoder.decode(bytes));
    } catch {
        return fallback;
    }
}

export function write({ file, data } = {}) {
    const path = resolve(file);
    const json = JSON.stringify(data, null, 2);
    // Atomik yazım: yarım kalan yazma yerleşimi bozmasın.
    const target = Gio.File.new_for_path(path);
    target.replace_contents(
        encoder.encode(json),
        null,
        false,
        Gio.FileCreateFlags.REPLACE_DESTINATION,
        null
    );
    return { ok: true, path };
}

export function remove({ file } = {}) {
    const path = resolve(file);
    try {
        Gio.File.new_for_path(path).delete(null);
        return { ok: true };
    } catch {
        return { ok: false };
    }
}
