//
// Pil durumu — /sys/class/power_supply üzerinden (upower'a bağımlı değil).
//

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { readText, listDir } from './util.js';
import * as airpods from './airpods.js';

const ROOT = '/sys/class/power_supply';

function num(path) {
    const text = readText(path);
    if (text === null)
        return null;
    const value = Number(text.trim());
    return Number.isFinite(value) ? value : null;
}

function str(path) {
    const text = readText(path);
    return text === null ? null : text.trim();
}

/** İlk gerçek pili bulur (klavye/fare pillerini atlar). */
function findBattery() {
    for (const name of listDir(ROOT)) {
        const base = `${ROOT}/${name}`;
        if (str(`${base}/type`) !== 'Battery')
            continue;
        // scope=Device olanlar çevre birimi pilleri (kablosuz fare vb.)
        if (str(`${base}/scope`) === 'Device')
            continue;
        return base;
    }
    return null;
}

// UPower aygıt tipi -> widget'ta gösterilecek simge
const KIND_ICONS = {
    'battery': '💻',
    'ups': '🔌',
    'mouse': '🖱️',
    'keyboard': '⌨️',
    'headset': '🎧',
    'headphones': '🎧',
    'phone': '📱',
    'tablet': '📱',
    'gaming-input': '🎮',
    'pen': '✏️',
    'touchpad': '⬜',
    'speakers': '🔊',
    'unknown': '🔋',
};

/** /sys'teki bir güç kaynağı girdisini widget biçimine çevirir. */
function describeSupply(name) {
    const base = `${ROOT}/${name}`;
    if (str(`${base}/type`) !== 'Battery')
        return null;

    const percent = num(`${base}/capacity`);
    if (percent === null)
        return null;

    const state = str(`${base}/status`) ?? 'Unknown';
    const isPeripheral = str(`${base}/scope`) === 'Device';
    const model = str(`${base}/model_name`);

    // Çevre birimlerinde tip bilgisi yok; adından tahmin ediyoruz.
    const hint = `${name} ${model ?? ''}`.toLowerCase();
    let kind = 'battery';
    if (isPeripheral) {
        if (/mouse/.test(hint)) kind = 'mouse';
        else if (/kbd|keyboard/.test(hint)) kind = 'keyboard';
        else if (/head|airpod|buds|hs_/.test(hint)) kind = 'headset';
        else if (/controller|gamepad|joy/.test(hint)) kind = 'gaming-input';
        else kind = 'unknown';
    }

    return {
        id: name,
        kind,
        icon: KIND_ICONS[kind] ?? KIND_ICONS.unknown,
        // Sistem pilinin model alanı genelde okunmaz bir parça numarası olur.
        name: isPeripheral ? (model || name) : 'Dizüstü',
        percent: Math.round(percent),
        state,
        charging: state === 'Charging',
        full: state === 'Full',
        peripheral: isPeripheral,
    };
}

// ------------------------------------------------------ D-Bus üzerinden piller
//
// Bluetooth aygıtlarının pili /sys'te görünmez. İki kaynak birden okunuyor:
// UPower (çoğu aygıtı toplar) ve doğrudan BlueZ'in org.bluez.Battery1 arayüzü
// (UPower'ın kaçırdığı durumlar için).

function systemBusCall(dest, path, iface, method, params) {
    return Gio.DBus.system.call_sync(
        dest, path, iface, method, params, null,
        Gio.DBusCallFlags.NONE, 800, null
    ).recursiveUnpack();
}

/** UPower aygıt tipi (enum) -> içeride kullandığımız tür adı */
const UPOWER_KINDS = {
    2: 'battery', 3: 'ups', 5: 'mouse', 6: 'keyboard', 8: 'phone',
    9: 'media-player', 10: 'tablet', 12: 'gaming-input', 13: 'pen',
    14: 'touchpad', 17: 'headset', 18: 'speakers', 19: 'headphones',
    26: 'wearable', 28: 'unknown',
};

const UPOWER_STATES = { 1: 'Charging', 2: 'Discharging', 3: 'Empty', 4: 'Full' };

/**
 * @param {Set<string>} skipNative - /sys'ten zaten okunan güç kaynağı adları
 *   (ör. "BAT1"). UPower aynı pili farklı bir adla bildirdiği için ada göre
 *   tekilleştirme yetmiyor; kaynak yolu üzerinden eleniyor.
 */
function upowerDevices(skipNative) {
    let paths;
    try {
        [paths] = systemBusCall('org.freedesktop.UPower', '/org/freedesktop/UPower',
            'org.freedesktop.UPower', 'EnumerateDevices', null);
    } catch {
        return [];   // UPower yoksa sessizce geç
    }

    const out = [];
    for (const path of paths) {
        // Toplam durumu özetleyen sanal aygıt listede olmamalı.
        if (path.endsWith('/DisplayDevice'))
            continue;

        let props;
        try {
            [props] = systemBusCall('org.freedesktop.UPower', path,
                'org.freedesktop.DBus.Properties', 'GetAll',
                new GLib.Variant('(s)', ['org.freedesktop.UPower.Device']));
        } catch {
            continue;
        }

        const kind = UPOWER_KINDS[props.Type];
        if (!kind || props.IsPresent === false)
            continue;
        // Dizüstü pili zaten /sys'ten okundu; burada yalnızca çevre birimleri.
        if (skipNative.has(props.NativePath))
            continue;

        const percent = Number(props.Percentage);
        if (!Number.isFinite(percent))
            continue;

        const state = UPOWER_STATES[props.State] ?? 'Unknown';
        out.push({
            id: path,
            kind,
            icon: KIND_ICONS[kind] ?? KIND_ICONS.unknown,
            name: props.Model || props.NativePath || 'Aygıt',
            percent: Math.round(percent),
            state,
            charging: state === 'Charging',
            full: state === 'Full',
            peripheral: true,
            source: 'upower',
        });
    }
    return out;
}

/** BlueZ simge adı -> tür */
const BLUEZ_ICONS = {
    'audio-headphones': 'headphones',
    'audio-headset': 'headset',
    'audio-card': 'speakers',
    'input-mouse': 'mouse',
    'input-keyboard': 'keyboard',
    'input-gaming': 'gaming-input',
    'input-tablet': 'pen',
    'phone': 'phone',
};

function bluezDevices() {
    let objects;
    try {
        [objects] = systemBusCall('org.bluez', '/',
            'org.freedesktop.DBus.ObjectManager', 'GetManagedObjects', null);
    } catch {
        return [];   // BlueZ çalışmıyor
    }

    const out = [];
    for (const [path, interfaces] of Object.entries(objects)) {
        const battery = interfaces['org.bluez.Battery1'];
        const device = interfaces['org.bluez.Device1'];
        if (!battery || !device || device.Connected === false)
            continue;

        const percent = Number(battery.Percentage);
        if (!Number.isFinite(percent))
            continue;

        const kind = BLUEZ_ICONS[device.Icon] ?? 'unknown';
        out.push({
            id: path,
            kind,
            icon: KIND_ICONS[kind] ?? KIND_ICONS.unknown,
            name: device.Alias || device.Name || 'Bluetooth aygıtı',
            percent: Math.round(percent),
            state: 'Discharging',
            charging: false,
            full: false,
            peripheral: true,
            source: 'bluez',
        });
    }
    return out;
}

/**
 * Sistem pili ve pil bildiren tüm çevre birimleri.
 * Bluetooth kulaklık/fare bağlandığında listeye kendiliğinden eklenir.
 */
export function devices() {
    const list = listDir(ROOT)
        .map(describeSupply)
        .filter(Boolean);

    // UPower ve BlueZ aynı aygıtı iki kez bildirebilir; ada göre teke indiriyoruz.
    // AirPods en sonda: BlueZ pili bildiriyorsa onun kaydı öncelikli olsun.
    const skipNative = new Set(list.map(d => d.id));
    const seen = new Set(list.map(d => d.name.toLowerCase()));
    for (const device of [...upowerDevices(skipNative), ...bluezDevices(), ...airpods.batteries()]) {
        const key = device.name.toLowerCase();
        if (seen.has(key))
            continue;
        seen.add(key);
        list.push(device);
    }

    // Dizüstü pili hep başta dursun.
    list.sort((a, b) => Number(a.peripheral) - Number(b.peripheral));

    const mains = listDir(ROOT).find(n => str(`${ROOT}/${n}/type`) === 'Mains');
    return {
        plugged: mains ? num(`${ROOT}/${mains}/online`) === 1 : null,
        devices: list,
    };
}

export function status() {
    const base = findBattery();
    if (!base) {
        const ac = listDir(ROOT).find(n => str(`${ROOT}/${n}/type`) === 'Mains');
        return {
            present: false,
            charging: ac ? num(`${ROOT}/${ac}/online`) === 1 : true,
            percent: null,
        };
    }

    const percent = num(`${base}/capacity`);
    const state = str(`${base}/status`) ?? 'Unknown';

    // Çekirdek iki farklı birim ailesinden birini bildirir:
    //   enerji  -> energy_now/energy_full (µWh), power_now (µW)
    //   yük     -> charge_now/charge_full (µAh), current_now (µA)
    // Hangisi varsa o kullanılır; yük ailesinde watt için gerilim gerekir.
    const energyNow = num(`${base}/energy_now`);
    const energyFull = num(`${base}/energy_full`);
    const chargeNow = num(`${base}/charge_now`);
    const chargeFull = num(`${base}/charge_full`);

    const isEnergy = energyNow !== null && energyFull !== null;
    const now = isEnergy ? energyNow : chargeNow;
    const full = isEnergy ? energyFull : chargeFull;
    const design = isEnergy
        ? num(`${base}/energy_full_design`)
        : num(`${base}/charge_full_design`);

    // Akım/güç: power_now yoksa current_now'a düş.
    const powerMicro = num(`${base}/power_now`);
    const currentMicro = num(`${base}/current_now`);
    const voltageMicro = num(`${base}/voltage_now`);

    // Watt cinsinden anlık tüketim.
    let watts = null;
    if (powerMicro !== null && powerMicro > 0)
        watts = powerMicro / 1e6;
    else if (currentMicro !== null && currentMicro > 0 && voltageMicro !== null)
        watts = (currentMicro / 1e6) * (voltageMicro / 1e6);

    // Kalan süre: birim ailesi içinde kalarak (µWh/µW ya da µAh/µA) saat verir.
    const rate = isEnergy ? powerMicro : (currentMicro ?? powerMicro);
    let secondsLeft = null;
    if (rate && rate > 0 && now !== null && full !== null && state !== 'Full') {
        const remaining = state === 'Charging' ? full - now : now;
        if (remaining > 0)
            secondsLeft = Math.round((remaining / rate) * 3600);
    }

    return {
        present: true,
        percent: percent === null ? null : Math.round(percent),
        state,                                   // Charging | Discharging | Full | Not charging
        charging: state === 'Charging',
        full: state === 'Full',
        watts: watts === null ? null : Math.round(watts * 10) / 10,
        health: (full && design) ? Math.round((full / design) * 100) : null,
        secondsLeft,
        vendor: str(`${base}/manufacturer`),
        model: str(`${base}/model_name`),
        cycles: num(`${base}/cycle_count`),
    };
}
