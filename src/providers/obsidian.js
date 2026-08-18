//
// Obsidian kasası — son notlar, hızlı yakalama ve notu Obsidian'da açma.
//
// Kasa listesi Obsidian'ın kendi kaydından okunur; ayrıca bir yol elle de
// verilebilir. Yazma işlemleri kasa dizinlerinin dışına çıkamaz.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import { readText } from './util.js';

const decoder = new TextDecoder();
const encoder = new TextEncoder();

const REGISTRY = GLib.build_filenamev([GLib.get_user_config_dir(), 'obsidian', 'obsidian.json']);
const SKIP_DIRS = new Set(['.obsidian', '.trash', '.git', 'node_modules']);
const MAX_DEPTH = 6;
const MAX_NOTES = 500;

/** Obsidian'ın kayıtlı kasaları. */
export function vaults() {
    const text = readText(REGISTRY);
    if (!text)
        return [];

    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch {
        return [];
    }

    return Object.entries(parsed.vaults ?? {})
        .filter(([, vault]) => vault && vault.path)
        .map(([id, vault]) => ({
            id,
            path: vault.path,
            name: GLib.path_get_basename(vault.path),
            lastOpened: vault.ts ?? null,
            open: Boolean(vault.open),
        }))
        .sort((a, b) => (b.lastOpened ?? 0) - (a.lastOpened ?? 0));
}

/** İstenen kasayı seçer: verilen yol > açık olan > ilk kayıtlı. */
function resolveVault(path) {
    const known = vaults();
    if (path) {
        const hit = known.find(v => v.path === path);
        return hit ?? { path, name: GLib.path_get_basename(path), id: null };
    }
    return known.find(v => v.open) ?? known[0] ?? null;
}

/** Bir dosyanın gerçekten kasa içinde kaldığını doğrular. */
function assertInside(vaultPath, target) {
    const root = Gio.File.new_for_path(vaultPath);
    const file = Gio.File.new_for_path(target);
    if (!root.equal(file) && !file.has_prefix(root))
        throw new Error('Yol kasanın dışında');
    return file;
}

function walk(dir, base, depth, out) {
    if (depth > MAX_DEPTH || out.length >= MAX_NOTES)
        return;

    let iter;
    try {
        iter = dir.enumerate_children(
            'standard::name,standard::type,standard::is-hidden,standard::size,time::modified',
            Gio.FileQueryInfoFlags.NONE, null);
    } catch {
        return;
    }

    let info;
    while ((info = iter.next_file(null)) !== null) {
        if (out.length >= MAX_NOTES)
            break;

        const name = info.get_name();
        const child = dir.get_child(name);

        if (info.get_file_type() === Gio.FileType.DIRECTORY) {
            if (SKIP_DIRS.has(name) || info.get_is_hidden())
                continue;
            walk(child, base, depth + 1, out);
        } else if (name.endsWith('.md')) {
            out.push({
                path: child.get_path(),
                relative: base.get_relative_path(child),
                title: name.slice(0, -3),
                size: info.get_size(),
                modified: info.get_attribute_uint64('time::modified') * 1000,
            });
        }
    }
}

/** Kasadaki notlar, en son değiştirilen başta. */
export function recent({ vault: vaultPath, limit = 8 } = {}) {
    const vault = resolveVault(vaultPath);
    if (!vault)
        throw new Error('Obsidian kasası bulunamadı — widget ayarlarından yol verin');

    const root = Gio.File.new_for_path(vault.path);
    if (!root.query_exists(null))
        throw new Error(`Kasa yolu yok: ${vault.path}`);

    const notes = [];
    walk(root, root, 0, notes);
    notes.sort((a, b) => b.modified - a.modified);

    return {
        vault: { name: vault.name, path: vault.path },
        total: notes.length,
        notes: notes.slice(0, limit).map(note => ({
            ...note,
            // Liste altındaki tek satırlık önizleme.
            excerpt: excerptOf(note.path),
        })),
    };
}

/** Notun başlık ve ön bilgi satırlarını atlayıp ilk anlamlı satırı alır. */
function excerptOf(path) {
    const text = readText(path);
    if (!text)
        return '';

    let body = text;
    if (body.startsWith('---')) {
        const end = body.indexOf('\n---', 3);
        if (end !== -1)
            body = body.slice(end + 4);
    }

    for (const line of body.split('\n')) {
        const clean = line
            .replace(/^\s*[-*+]\s+(\[[ x]\]\s*)?/, '')   // liste ve görev işareti
            .replace(/^#+\s*/, '')                        // başlık
            .replace(/[*_`>[\]]/g, '')                    // kalan markdown
            .trim();
        if (clean)
            return clean.slice(0, 120);
    }
    return '';
}

// --------------------------------------------------------------- Günlük not

/** .obsidian/daily-notes.json okunur; yoksa kök dizin + YYYY-MM-DD. */
function dailyConfig(vaultPath) {
    const text = readText(GLib.build_filenamev([vaultPath, '.obsidian', 'daily-notes.json']));
    let config = {};
    try {
        config = text ? JSON.parse(text) : {};
    } catch { /* varsayılanlar */ }

    return {
        folder: config.folder ?? '',
        format: config.format ?? 'YYYY-MM-DD',
    };
}

/** Moment biçiminden yalnızca yaygın tarih belirteçleri desteklenir. */
function formatDate(format, date) {
    const pad = (n) => String(n).padStart(2, '0');
    return format
        .replace(/YYYY/g, date.getFullYear())
        .replace(/MM/g, pad(date.getMonth() + 1))
        .replace(/DD/g, pad(date.getDate()));
}

export function dailyNote({ vault: vaultPath } = {}) {
    const vault = resolveVault(vaultPath);
    if (!vault)
        throw new Error('Obsidian kasası bulunamadı');

    const { folder, format } = dailyConfig(vault.path);
    const name = `${formatDate(format, new Date())}.md`;
    const parts = folder ? [vault.path, folder, name] : [vault.path, name];
    const path = GLib.build_filenamev(parts);

    return {
        vault: { name: vault.name, path: vault.path },
        path,
        exists: Gio.File.new_for_path(path).query_exists(null),
    };
}

/**
 * Günlük nota (ya da verilen nota) bir satır ekler.
 * Not yoksa üst dizinleriyle birlikte oluşturulur.
 */
export function append({ vault: vaultPath, path, text } = {}) {
    if (!text || !text.trim())
        throw new Error('Boş not eklenmez');

    const vault = resolveVault(vaultPath);
    if (!vault)
        throw new Error('Obsidian kasası bulunamadı');

    const target = path ?? dailyNote({ vault: vaultPath }).path;
    const file = assertInside(vault.path, target);

    const parent = file.get_parent();
    if (parent && !parent.query_exists(null))
        parent.make_directory_with_parents(null);

    let existing = '';
    if (file.query_exists(null)) {
        const [ok, bytes] = GLib.file_get_contents(file.get_path());
        if (ok)
            existing = decoder.decode(bytes);
    }

    const stamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const line = `- ${stamp} ${text.trim()}\n`;
    const separator = (existing && !existing.endsWith('\n')) ? '\n' : '';

    file.replace_contents(
        encoder.encode(existing + separator + line),
        null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null
    );

    return { ok: true, path: file.get_path() };
}

/**
 * Notu Obsidian'da açar.
 *
 * obsidian:// şeması masaüstü sağlayıcısının genel izin listesinde yok;
 * URI burada kasadan doğrulanmış verilerle kurulduğu için ayrı tutuluyor.
 */
export function open({ vault: vaultPath, path } = {}) {
    const vault = resolveVault(vaultPath);
    if (!vault)
        throw new Error('Obsidian kasası bulunamadı');

    let uri = `obsidian://open?vault=${encodeURIComponent(vault.name)}`;
    if (path) {
        const file = assertInside(vault.path, path);
        const relative = Gio.File.new_for_path(vault.path).get_relative_path(file);
        if (relative)
            uri += `&file=${encodeURIComponent(relative.replace(/\.md$/, ''))}`;
    }

    Gio.AppInfo.launch_default_for_uri(uri, null);
    return { ok: true, uri };
}
