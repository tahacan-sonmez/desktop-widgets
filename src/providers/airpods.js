//
// AirPods pil seviyesi — BLE yayınından.
//
// BlueZ, AirPods için org.bluez.Battery1 arayüzünü yalnızca main.conf'ta
// "Experimental = true" iken açar (Apple pili HFP genişletmesiyle bildirir ve
// bu, BatteryProvider API'sinden geçer). Root erişimi gerektirmeyen yol:
// Apple'ın yakınlık yayınını (üretici kimliği 0x004C, ileti tipi 0x07) BLE
// taramasıyla yakalayıp içindeki pil dörtlüklerini çözmek.
//
// Yayın Apple'ın belgelenmemiş biçimi; alan konumları açık kaynak
// gerçeklemelerden (AirStatus vb.) alındı. Biçim değişirse çözümleme sessizce
// başarısız olur ve widget yalnızca diğer pilleri gösterir.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

const ADAPTER = '/org/bluez/hci0';
const APPLE_COMPANY = 76;          // 0x004C
const PROXIMITY_TYPE = 0x07;
const PAYLOAD_BYTES = 27;

// Tarama sürekli açık kalmasın: kısa aralıklarla yoklanır.
const BURST_SECONDS = 6;
const BURST_EVERY_SECONDS = 120;
const READING_TTL_MS = 10 * 60 * 1000;

let watching = false;
let scanning = false;
let latest = null;   // { left, right, caseLevel, charging, rssi, at }

function bus() {
    return Gio.DBus.system;
}

function bluez(path, iface, method, params) {
    return bus().call_sync('org.bluez', path, iface, method, params, null,
        Gio.DBusCallFlags.NONE, 2000, null);
}

/** Yayındaki dörtlükleri yüzdeye çevirir; 0x0F "bilinmiyor" demek. */
function levelOf(nibble) {
    return nibble <= 10 ? nibble * 10 : null;
}

/**
 * 27 baytlık yakınlık yayınını çözer.
 *
 * Kulaklıklar ters takıldığında sol/sağ alanları yer değiştirir; bunu
 * durum baytındaki bir bayrak bildirir (flip).
 */
function decode(bytes) {
    const hex = Array.from(bytes)
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    const nibble = (index) => parseInt(hex[index], 16);

    const flip = (nibble(10) & 0x02) === 0;
    const left = levelOf(nibble(flip ? 12 : 13));
    const right = levelOf(nibble(flip ? 13 : 12));
    const caseLevel = levelOf(nibble(15));

    const charge = nibble(14);
    return {
        left,
        right,
        caseLevel,
        leftCharging: (charge & (flip ? 0b0010 : 0b0001)) !== 0,
        rightCharging: (charge & (flip ? 0b0001 : 0b0010)) !== 0,
        caseCharging: (charge & 0b0100) !== 0,
    };
}

function consider(props) {
    const manufacturer = props.ManufacturerData;
    if (!manufacturer)
        return;

    for (const [company, bytes] of Object.entries(manufacturer)) {
        if (Number(company) !== APPLE_COMPANY)
            continue;

        const payload = Array.from(bytes);
        if (payload.length !== PAYLOAD_BYTES || payload[0] !== PROXIMITY_TYPE)
            continue;

        const rssi = typeof props.RSSI === 'number' ? props.RSSI : -999;
        // Birden çok Apple aygıtı varsa en yakındaki bizim kulaklığımızdır.
        if (latest && rssi < latest.rssi - 12 && Date.now() - latest.at < 30000)
            continue;

        const decoded = decode(payload);
        if (decoded.left === null && decoded.right === null)
            continue;

        latest = { ...decoded, rssi, at: Date.now() };
    }
}

function burst() {
    if (scanning)
        return GLib.SOURCE_CONTINUE;

    try {
        bluez(ADAPTER, 'org.bluez.Adapter1', 'SetDiscoveryFilter',
            new GLib.Variant('(a{sv})', [{
                Transport: new GLib.Variant('s', 'le'),
                DuplicateData: new GLib.Variant('b', true),
            }]));
        bluez(ADAPTER, 'org.bluez.Adapter1', 'StartDiscovery', null);
        scanning = true;
    } catch (e) {
        // Bluetooth kapalı ya da adaptör yok — sessizce vazgeç.
        return GLib.SOURCE_CONTINUE;
    }

    GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, BURST_SECONDS, () => {
        try {
            bluez(ADAPTER, 'org.bluez.Adapter1', 'StopDiscovery', null);
        } catch { /* zaten durmuş olabilir */ }
        scanning = false;
        return GLib.SOURCE_REMOVE;
    });

    return GLib.SOURCE_CONTINUE;
}

/** Sinyal aboneliğini kurar ve tarama döngüsünü başlatır (bir kez). */
export function watch() {
    if (watching)
        return;
    watching = true;

    bus().signal_subscribe('org.bluez', 'org.freedesktop.DBus.Properties',
        'PropertiesChanged', null, null, Gio.DBusSignalFlags.NONE,
        (_conn, _sender, _path, _iface, _signal, params) => {
            const [iface, changed] = params.recursiveUnpack();
            if (iface === 'org.bluez.Device1')
                consider(changed);
        });

    bus().signal_subscribe('org.bluez', 'org.freedesktop.DBus.ObjectManager',
        'InterfacesAdded', null, null, Gio.DBusSignalFlags.NONE,
        (_conn, _sender, _path, _iface, _signal, params) => {
            const [, interfaces] = params.recursiveUnpack();
            const device = interfaces['org.bluez.Device1'];
            if (device)
                consider(device);
        });

    burst();
    GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, BURST_EVERY_SECONDS, burst);
}

/** Bağlı Bluetooth ses aygıtının görünen adı (yoksa null). */
function connectedName() {
    try {
        const [objects] = bluez('/', 'org.freedesktop.DBus.ObjectManager',
            'GetManagedObjects', null).recursiveUnpack();

        for (const interfaces of Object.values(objects)) {
            const device = interfaces['org.bluez.Device1'];
            if (device && device.Connected && /audio-head/.test(device.Icon ?? ''))
                return device.Alias || device.Name || null;
        }
    } catch { /* BlueZ yok */ }
    return null;
}

/**
 * Son okunan değer, pil widget'ının beklediği biçimde.
 * Okuma yoksa ya da bayatladıysa boş dizi döner.
 */
export function batteries() {
    watch();

    if (!latest || Date.now() - latest.at > READING_TTL_MS)
        return [];

    const name = connectedName() ?? 'AirPods';
    const out = [];

    // Kulaklıklar tek halka olarak gösteriliyor: düşük olan taraf belirleyici.
    const buds = [latest.left, latest.right].filter(v => v !== null);
    if (buds.length) {
        out.push({
            id: 'airpods-buds',
            kind: 'headphones',
            icon: '🎧',
            name,
            detail: `Sol %${latest.left ?? '—'} · Sağ %${latest.right ?? '—'}`,
            percent: Math.min(...buds),
            state: (latest.leftCharging || latest.rightCharging) ? 'Charging' : 'Discharging',
            charging: latest.leftCharging || latest.rightCharging,
            full: false,
            peripheral: true,
            source: 'ble',
        });
    }

    if (latest.caseLevel !== null) {
        out.push({
            id: 'airpods-case',
            kind: 'case',
            icon: '🧰',
            name: `${name} kutusu`,
            percent: latest.caseLevel,
            state: latest.caseCharging ? 'Charging' : 'Discharging',
            charging: latest.caseCharging,
            full: false,
            peripheral: true,
            source: 'ble',
        });
    }

    return out;
}
