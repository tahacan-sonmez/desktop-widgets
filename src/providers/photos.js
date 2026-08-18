//
// Fotoğraflar — yerel resim klasörünü tarayıp slayt gösterisi için liste üretir.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import { memoize } from './util.js';

const EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif', '.bmp']);
const MAX_FILES = 400;
const MAX_DEPTH = 4;

function isImage(name) {
    const dot = name.lastIndexOf('.');
    return dot !== -1 && EXTENSIONS.has(name.slice(dot).toLowerCase());
}

// Ekran görüntüleri "anılar" akışını boğuyor; varsayılan olarak elenirler.
const SCREENSHOT_NAMES = /^(ekran görüntüsü|ekran alıntısı|screenshot|screen shot|captura)/i;

function walk(dir, depth, out, includeScreenshots) {
    if (depth > MAX_DEPTH || out.length >= MAX_FILES)
        return;

    let iter;
    try {
        iter = dir.enumerate_children(
            'standard::name,standard::type,standard::is-hidden,time::modified',
            Gio.FileQueryInfoFlags.NONE, null);
    } catch {
        return;
    }

    let info;
    while ((info = iter.next_file(null)) !== null) {
        if (out.length >= MAX_FILES)
            break;
        if (info.get_is_hidden())
            continue;

        const child = dir.get_child(info.get_name());
        if (info.get_file_type() === Gio.FileType.DIRECTORY) {
            walk(child, depth + 1, out, includeScreenshots);
        } else if (isImage(info.get_name())) {
            if (!includeScreenshots && SCREENSHOT_NAMES.test(info.get_name()))
                continue;
            out.push({
                uri: child.get_uri(),
                name: info.get_name(),
                modified: info.get_attribute_uint64('time::modified') * 1000,
            });
        }
    }
}

export const list = memoize(300, async ({ path, includeScreenshots = false } = {}) => {
    const root = path
        ? Gio.File.new_for_path(path)
        : Gio.File.new_for_path(
            GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ??
            GLib.build_filenamev([GLib.get_home_dir(), 'Resimler']));

    const files = [];
    walk(root, 0, files, includeScreenshots);
    // En yeniden eskiye — "Anılar" hissi için.
    files.sort((a, b) => b.modified - a.modified);

    return { root: root.get_path(), count: files.length, photos: files };
});
