//
// Sağlayıcıların paylaştığı küçük yardımcılar.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

const decoder = new TextDecoder();

/** Bir dosyayı metin olarak okur; okunamazsa null döner. */
export function readText(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        return ok ? decoder.decode(bytes) : null;
    } catch {
        return null;
    }
}

/** Bir dizindeki girdileri listeler; okunamazsa boş dizi. */
export function listDir(path) {
    try {
        const dir = Gio.File.new_for_path(path);
        const iter = dir.enumerate_children('standard::name,standard::type',
            Gio.FileQueryInfoFlags.NONE, null);
        const out = [];
        let info;
        while ((info = iter.next_file(null)) !== null)
            out.push(info.get_name());
        return out;
    } catch {
        return [];
    }
}

let _session = null;
function session() {
    if (!_session) {
        _session = new Soup.Session({ timeout: 15 });
        _session.set_user_agent('desktop-widgets/1.0');
    }
    return _session;
}

/**
 * Yanıt kodunu güvenle okur.
 *
 * Soup.Status bir enum olduğu için GJS, listede olmayan kodlarda (429 gibi)
 * getter'ı okurken hata fırlatıyor. Kodu o hata mesajından geri kazanıyoruz.
 */
function statusOf(message) {
    try {
        return message.get_status();
    } catch (e) {
        const match = /(\d{3})/.exec(e.message);
        return match ? Number(match[1]) : 0;
    }
}

/**
 * HTTP GET — gövdeyi metin olarak döndüren promise.
 * Ağ işleri GJS tarafında yapılır; böylece web tarafı CORS'a takılmaz.
 */
export function httpGet(url, headers = {}) {
    return new Promise((resolve, reject) => {
        let message;
        try {
            message = Soup.Message.new('GET', url);
        } catch (e) {
            reject(new Error(`Geçersiz URL: ${url}`));
            return;
        }
        if (!message) {
            reject(new Error(`Geçersiz URL: ${url}`));
            return;
        }
        for (const [k, v] of Object.entries(headers))
            message.request_headers.append(k, v);

        session().send_and_read_async(message, GLib.PRIORITY_DEFAULT, null, (self, res) => {
            try {
                const bytes = self.send_and_read_finish(res);
                const status = statusOf(message);
                if (status < 200 || status >= 300) {
                    reject(new Error(`HTTP ${status} — ${url}`));
                    return;
                }
                resolve(decoder.decode(bytes.get_data()));
            } catch (e) {
                reject(new Error(`İstek başarısız (${url}): ${e.message}`));
            }
        });
    });
}

/** HTTP GET + JSON.parse */
export async function httpGetJson(url, headers = {}) {
    const text = await httpGet(url, headers);
    return JSON.parse(text);
}

/**
 * Bellek içi önbellek: aynı veriyi ttl saniye boyunca tekrar çekmez.
 * Uçuştaki istekler de paylaşılır — aynı anda açılan iki hava widget'ı
 * tek bir ağ isteğine düşer.
 */
export function memoize(ttlSeconds, fn) {
    const cache = new Map();
    const inflight = new Map();

    return (params = {}) => {
        const key = JSON.stringify(params);
        const hit = cache.get(key);
        if (hit && Date.now() - hit.at < ttlSeconds * 1000)
            return Promise.resolve(hit.value);

        if (inflight.has(key))
            return inflight.get(key);

        const promise = Promise.resolve(fn(params))
            .then((value) => {
                cache.set(key, { at: Date.now(), value });
                return value;
            })
            .finally(() => inflight.delete(key));

        inflight.set(key, promise);
        return promise;
    };
}
