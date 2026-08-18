//
// Pencereyi masaüstü katmanına çivileme.
//
// GNOME/Mutter wlr-layer-shell protokolünü uygulamıyor, dolayısıyla saf Wayland'da
// bir pencereyi "duvar kâğıdının üstü, diğer pencerelerin altı" katmanına koymanın
// yolu yok. Çözüm: pencereyi XWayland üzerinde açıp (GDK_BACKEND=x11) EWMH
// özelliklerini set etmek. Mutter bu ipuçlarına XWayland istemcileri için uyuyor.
//

import GLib from 'gi://GLib';
// GdkX11 tiplerinin GJS'e kaydolması için içe aktarılması şart; aksi hâlde
// yüzey nesnesinde get_xid() görünmez.
import GdkX11 from 'gi://GdkX11?version=4.0';

/** xprop'u sessizce çalıştırır; hata durumunda false döner. */
function xprop(args) {
    try {
        const [ok, , stderr, status] = GLib.spawn_sync(
            null,
            ['xprop', ...args],
            null,
            GLib.SpawnFlags.SEARCH_PATH,
            null
        );
        if (!ok || status !== 0) {
            const msg = stderr ? new TextDecoder().decode(stderr).trim() : '';
            if (msg)
                printerr(`[x11] xprop ${args.join(' ')}: ${msg}`);
            return false;
        }
        return true;
    } catch (e) {
        printerr(`[x11] xprop çalıştırılamadı: ${e.message}`);
        return false;
    }
}

/**
 * Verilen GdkSurface'i masaüstü katmanına sabitler.
 * @param {Gdk.Surface} surface - Gerçeklenmiş (realized) pencere yüzeyi.
 * @returns {boolean} X11 üzerinde miyiz ve işlem yapıldı mı.
 */
export function pinToDesktop(surface) {
    if (!(surface instanceof GdkX11.X11Surface)) {
        printerr('[x11] X11 yüzeyi değil — masaüstüne çivileme atlandı. ' +
                 'GDK_BACKEND=x11 ile başlattığınızdan emin olun.');
        return false;
    }

    const xid = `0x${surface.get_xid().toString(16)}`;

    // Pencere tipini DESKTOP yap: dekorasyonsuz, görev çubuğunda görünmez,
    // tüm çalışma alanlarında, her zaman en altta.
    xprop(['-id', xid, '-f', '_NET_WM_WINDOW_TYPE', '32a',
           '-set', '_NET_WM_WINDOW_TYPE', '_NET_WM_WINDOW_TYPE_DESKTOP']);

    // Bazı durumlarda tip tek başına yetmiyor; durum ipuçlarını da ekle.
    xprop(['-id', xid, '-f', '_NET_WM_STATE', '32a',
           '-set', '_NET_WM_STATE',
           '_NET_WM_STATE_BELOW,_NET_WM_STATE_STICKY,' +
           '_NET_WM_STATE_SKIP_TASKBAR,_NET_WM_STATE_SKIP_PAGER']);

    // Tüm çalışma alanlarında görünsün (0xFFFFFFFF = all desktops).
    xprop(['-id', xid, '-f', '_NET_WM_DESKTOP', '32c',
           '-set', '_NET_WM_DESKTOP', '0xFFFFFFFF']);

    return true;
}
