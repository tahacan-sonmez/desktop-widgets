//
// "Şu An Çalıyor" — MPRIS2 üzerinden medya oynatıcı durumu ve kontrolü.
// Spotify, Firefox, VLC, Rhythmbox vb. hepsi bu arayüzü konuşur.
//

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const BUS_PREFIX = 'org.mpris.MediaPlayer2.';
const OBJECT_PATH = '/org/mpris/MediaPlayer2';
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player';
const ROOT_IFACE = 'org.mpris.MediaPlayer2';
const PROPS_IFACE = 'org.freedesktop.DBus.Properties';

function bus() {
    return Gio.DBus.session;
}

function callSync(name, iface, method, params, path = OBJECT_PATH) {
    return bus().call_sync(
        name, path, iface, method, params, null,
        Gio.DBusCallFlags.NONE, 800, null
    );
}

function getAll(name, iface) {
    try {
        const result = callSync(name, PROPS_IFACE, 'GetAll',
            new GLib.Variant('(s)', [iface]));
        return result.recursiveUnpack()[0];
    } catch {
        return {};
    }
}

function playerNames() {
    try {
        const result = bus().call_sync(
            'org.freedesktop.DBus', '/org/freedesktop/DBus',
            'org.freedesktop.DBus', 'ListNames', null, null,
            Gio.DBusCallFlags.NONE, 800, null
        );
        return result.recursiveUnpack()[0].filter(n => n.startsWith(BUS_PREFIX));
    } catch {
        return [];
    }
}

function describe(busName) {
    const player = getAll(busName, PLAYER_IFACE);
    const root = getAll(busName, ROOT_IFACE);
    const metadata = player.Metadata ?? {};

    // Canlı yayınlar mpris:length'i int64 max olarak bildirir; bunu "süre yok"
    // sayıyoruz. 24 saatten uzun her değer de aynı kategoriye giriyor.
    const MAX_LENGTH_US = 24 * 3600 * 1e6;
    const rawLength = Number(metadata['mpris:length'] ?? 0);
    const lengthUs = (Number.isFinite(rawLength) && rawLength > 0 && rawLength < MAX_LENGTH_US)
        ? rawLength
        : 0;

    const rawPosition = Number(player.Position ?? 0);
    const positionUs = (Number.isFinite(rawPosition) && rawPosition >= 0 && rawPosition < MAX_LENGTH_US)
        ? rawPosition
        : 0;

    return {
        bus: busName,
        id: busName.slice(BUS_PREFIX.length),
        identity: root.Identity ?? busName.slice(BUS_PREFIX.length),
        desktopEntry: root.DesktopEntry ?? null,
        status: player.PlaybackStatus ?? 'Stopped',   // Playing | Paused | Stopped
        canControl: player.CanControl !== false,
        canGoNext: player.CanGoNext !== false,
        canGoPrevious: player.CanGoPrevious !== false,
        shuffle: player.Shuffle ?? null,
        loop: player.LoopStatus ?? null,
        volume: typeof player.Volume === 'number' ? player.Volume : null,
        title: metadata['xesam:title'] ?? null,
        artist: Array.isArray(metadata['xesam:artist'])
            ? metadata['xesam:artist'].join(', ')
            : (metadata['xesam:artist'] ?? null),
        album: metadata['xesam:album'] ?? null,
        artUrl: metadata['mpris:artUrl'] ?? null,
        trackId: metadata['mpris:trackid'] ?? null,
        // Mikro saniye -> saniye
        length: lengthUs ? lengthUs / 1e6 : null,
        position: positionUs ? positionUs / 1e6 : 0,
        sampledAt: Date.now(),
    };
}

/** Çalan varsa onu, yoksa duraklatılmış ilk oynatıcıyı döndürür. */
export function status() {
    const players = playerNames().map(describe);
    if (!players.length)
        return { active: null, players: [] };

    const playing = players.find(p => p.status === 'Playing');
    const paused = players.find(p => p.status === 'Paused');

    return {
        active: playing ?? paused ?? players[0],
        players: players.map(p => ({ bus: p.bus, identity: p.identity, status: p.status })),
    };
}

/** PlayPause | Play | Pause | Next | Previous | Stop */
export function control({ action, bus: busName } = {}) {
    const allowed = ['PlayPause', 'Play', 'Pause', 'Next', 'Previous', 'Stop'];
    if (!allowed.includes(action))
        throw new Error(`Desteklenmeyen eylem: ${action}`);

    const target = busName ?? status().active?.bus;
    if (!target)
        throw new Error('Etkin oynatıcı yok');

    callSync(target, PLAYER_IFACE, action, null);
    return { ok: true };
}

export function seek({ position, bus: busName } = {}) {
    const active = busName ? { bus: busName } : status().active;
    if (!active)
        throw new Error('Etkin oynatıcı yok');

    const player = describe(active.bus);
    if (!player.trackId)
        throw new Error('Oynatıcı konum ayarlamayı desteklemiyor');

    callSync(active.bus, PLAYER_IFACE, 'SetPosition',
        new GLib.Variant('(ox)', [player.trackId, Math.round(position * 1e6)]));
    return { ok: true };
}

/** Bir Player özelliğini yazar (Shuffle, LoopStatus, Volume…). */
function setProperty(busName, property, variant) {
    const target = busName ?? status().active?.bus;
    if (!target)
        throw new Error('Etkin oynatıcı yok');

    callSync(target, PROPS_IFACE, 'Set',
        new GLib.Variant('(ssv)', [PLAYER_IFACE, property, variant]));
    return { ok: true };
}

export function setShuffle({ shuffle, bus: busName } = {}) {
    return setProperty(busName, 'Shuffle', new GLib.Variant('b', Boolean(shuffle)));
}

/** None | Track | Playlist */
export function setLoop({ loop, bus: busName } = {}) {
    const allowed = ['None', 'Track', 'Playlist'];
    if (!allowed.includes(loop))
        throw new Error(`Geçersiz tekrar kipi: ${loop}`);
    return setProperty(busName, 'LoopStatus', new GLib.Variant('s', loop));
}

export function setVolume({ volume, bus: busName } = {}) {
    const target = busName ?? status().active?.bus;
    if (!target)
        throw new Error('Etkin oynatıcı yok');

    callSync(target, PROPS_IFACE, 'Set',
        new GLib.Variant('(ssv)', [
            PLAYER_IFACE, 'Volume',
            new GLib.Variant('d', Math.min(1, Math.max(0, volume))),
        ]));
    return { ok: true };
}

/** PropertiesChanged sinyallerini dinleyip web tarafına anında haber verir. */
export function watch(bridge) {
    bus().signal_subscribe(
        null, PROPS_IFACE, 'PropertiesChanged', OBJECT_PATH, null,
        Gio.DBusSignalFlags.NONE,
        (_conn, sender, _path, _iface, _signal, params) => {
            const [ifaceName] = params.recursiveUnpack();
            if (ifaceName === PLAYER_IFACE)
                bridge.emit('mpris.changed', { sender });
        }
    );
}
