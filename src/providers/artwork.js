//
// Kapak görseli çözümleme.
//
// İki ayrı sorunu çözer:
//
// 1) Bazı oynatıcılar mpris:artUrl'i file:// olarak verir. Bu dosyalar
//    WebKit'in file:// kaynağından okunamayabilir; burada okunup data: URI'ye
//    çevrilerek web tarafına gömülür.
//
// 2) Chrome, kapağı mkstemp ile oluşturup dosyayı hemen siler; geriye ölü bir
//    yol kalır. Tarayıcıda çalan YouTube videoları için kapak, başlık aranarak
//    video kimliğinden kurulur.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import { httpGet, memoize } from './util.js';

const MAX_ART_BYTES = 4 * 1024 * 1024;

const MIME_BY_MAGIC = [
    [[0xFF, 0xD8, 0xFF], 'image/jpeg'],
    [[0x89, 0x50, 0x4E, 0x47], 'image/png'],
    [[0x47, 0x49, 0x46, 0x38], 'image/gif'],
    [[0x52, 0x49, 0x46, 0x46], 'image/webp'],
];

function sniffMime(bytes) {
    for (const [magic, mime] of MIME_BY_MAGIC) {
        if (magic.every((byte, i) => bytes[i] === byte))
            return mime;
    }
    return null;
}

/**
 * file:// kapağını data: URI'ye çevirir.
 * Dosya yoksa, okunamıyorsa veya görüntü değilse null döner.
 */
export function inlineArt({ uri } = {}) {
    if (!uri || !uri.startsWith('file://'))
        return null;

    try {
        const file = Gio.File.new_for_uri(uri);
        const info = file.query_info('standard::size', Gio.FileQueryInfoFlags.NONE, null);
        if (info.get_size() === 0 || info.get_size() > MAX_ART_BYTES)
            return null;

        const [ok, bytes] = file.load_contents(null);
        if (!ok || !bytes.length)
            return null;

        const mime = sniffMime(bytes);
        if (!mime)
            return null;

        return `data:${mime};base64,${GLib.base64_encode(bytes)}`;
    } catch {
        // Chrome'un sildiği geçici dosyalar buraya düşer — beklenen durum.
        return null;
    }
}

// --------------------------------------------------------------- YouTube

const THUMB_SIZES = ['maxresdefault', 'hqdefault'];

/**
 * YouTube'da başlığa göre arayıp ilk sonucun kapak görselini döndürür.
 *
 * Anahtarsız çalışsın diye arama sonucu sayfasından video kimliği ayıklanıyor;
 * YouTube işaretlemeyi değiştirirse sessizce null döner ve widget kendi
 * yedeğine düşer.
 */
export const youtubeThumbnail = memoize(21600, async ({ title, artist } = {}) => {
    if (!title)
        return null;

    const query = [title, artist].filter(Boolean).join(' ');
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;

    let html;
    try {
        html = await httpGet(url, {
            'Accept-Language': 'tr,en;q=0.8',
            // Onay duvarını atlamak için: rıza çerezi taklidi.
            Cookie: 'CONSENT=YES+1',
        });
    } catch {
        return null;
    }

    const match = html.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
    if (!match)
        return null;

    return {
        videoId: match[1],
        // maxres her videoda yoksa web tarafı hqdefault'a düşer.
        urls: THUMB_SIZES.map(size => `https://i.ytimg.com/vi/${match[1]}/${size}.jpg`),
    };
});
