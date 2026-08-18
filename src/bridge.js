//
// Web tarafı ile GJS tarafı arasındaki RPC köprüsü.
//
// Web  -> GJS : window.webkit.messageHandlers.bridge.postMessage(JSON)
// GJS  -> Web : webView.evaluate_javascript("window.__bridge.__settle(...)")
//

import WebKit from 'gi://WebKit?version=6.0';

export class Bridge {
    constructor() {
        this._methods = new Map();
        this._webView = null;
    }

    /**
     * Bir RPC metodu kaydeder.
     * @param {string} name
     * @param {(params: object) => any|Promise<any>} fn
     */
    register(name, fn) {
        this._methods.set(name, fn);
    }

    /** Bir modülün dışa açtığı tüm metodları "ad.metot" olarak kaydeder. */
    registerNamespace(namespace, methods) {
        for (const [name, fn] of Object.entries(methods))
            this.register(`${namespace}.${name}`, fn);
    }

    /** UserContentManager'a mesaj işleyicisini bağlar. */
    attach(userContentManager) {
        userContentManager.register_script_message_handler('bridge', null);
        userContentManager.connect('script-message-received::bridge',
            (_ucm, jsValue) => this._onMessage(jsValue));
    }

    setWebView(webView) {
        this._webView = webView;
    }

    /** GJS -> Web tek yönlü olay yayını. */
    emit(event, payload) {
        this._eval(`window.__bridge && window.__bridge.__event(${
            JSON.stringify(event)}, ${JSON.stringify(payload ?? null)})`);
    }

    async _onMessage(jsValue) {
        let request;
        try {
            request = JSON.parse(jsValue.to_string());
        } catch (e) {
            printerr(`[bridge] bozuk mesaj: ${e.message}`);
            return;
        }

        const { id, method, params } = request;
        const fn = this._methods.get(method);

        if (!fn) {
            this._settle(id, null, `Bilinmeyen metot: ${method}`);
            return;
        }

        try {
            const result = await fn(params ?? {});
            this._settle(id, result ?? null, null);
        } catch (e) {
            printerr(`[bridge] ${method} hatası: ${e.message}`);
            this._settle(id, null, e.message);
        }
    }

    _settle(id, result, error) {
        if (id === undefined || id === null)
            return;
        this._eval(`window.__bridge.__settle(${JSON.stringify(id)}, ${
            JSON.stringify(result)}, ${JSON.stringify(error)})`);
    }

    _eval(script) {
        if (!this._webView)
            return;
        try {
            this._webView.evaluate_javascript(script, -1, null, null, null, null);
        } catch (e) {
            printerr(`[bridge] evaluate_javascript: ${e.message}`);
        }
    }
}

/** Web tarafına enjekte edilen istemci tarafı köprü kodu. */
export function bridgeClientScript() {
    return `
    (function () {
        const pending = new Map();
        const listeners = new Map();
        let nextId = 1;

        window.__bridge = {
            call(method, params) {
                return new Promise((resolve, reject) => {
                    const id = nextId++;
                    pending.set(id, { resolve, reject });
                    window.webkit.messageHandlers.bridge.postMessage(
                        JSON.stringify({ id, method, params: params || {} }));
                });
            },
            on(event, fn) {
                if (!listeners.has(event)) listeners.set(event, new Set());
                listeners.get(event).add(fn);
                return () => listeners.get(event).delete(fn);
            },
            __settle(id, result, error) {
                const entry = pending.get(id);
                if (!entry) return;
                pending.delete(id);
                if (error) entry.reject(new Error(error));
                else entry.resolve(result);
            },
            __event(event, payload) {
                const set = listeners.get(event);
                if (set) for (const fn of set) { try { fn(payload); } catch (e) { console.error(e); } }
            },
        };
    })();
    `;
}

export const UserScript = WebKit.UserScript;
