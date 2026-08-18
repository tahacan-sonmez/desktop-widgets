//
// Sistem ölçümleri: CPU, bellek, disk, ağ, sıcaklık, çalışma süresi.
//

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import { readText, listDir } from './util.js';

let prevCpu = null;   // { total, idle, cores: [{total, idle}] }
let prevNet = null;   // { at, rx, tx }

function parseCpu() {
    const text = readText('/proc/stat');
    if (!text)
        return null;

    const cores = [];
    let aggregate = null;

    for (const line of text.split('\n')) {
        if (!line.startsWith('cpu'))
            continue;
        const parts = line.trim().split(/\s+/);
        const label = parts[0];
        const values = parts.slice(1).map(Number);
        // user nice system idle iowait irq softirq steal
        const idle = (values[3] ?? 0) + (values[4] ?? 0);
        const total = values.reduce((a, b) => a + b, 0);
        if (label === 'cpu')
            aggregate = { total, idle };
        else
            cores.push({ total, idle });
    }

    return aggregate ? { ...aggregate, cores } : null;
}

function deltaUsage(now, before) {
    if (!before)
        return 0;
    const totalDelta = now.total - before.total;
    const idleDelta = now.idle - before.idle;
    if (totalDelta <= 0)
        return 0;
    return Math.min(100, Math.max(0, ((totalDelta - idleDelta) / totalDelta) * 100));
}

export function cpu() {
    const now = parseCpu();
    if (!now)
        return { usage: 0, cores: [], model: 'bilinmiyor', count: 0 };

    const usage = deltaUsage(now, prevCpu);
    const cores = now.cores.map((core, i) =>
        deltaUsage(core, prevCpu?.cores?.[i]));

    prevCpu = now;

    const cpuinfo = readText('/proc/cpuinfo') ?? '';
    const modelLine = cpuinfo.split('\n').find(l => l.startsWith('model name'));
    const model = modelLine ? modelLine.split(':').slice(1).join(':').trim() : 'bilinmiyor';

    const loadText = readText('/proc/loadavg') ?? '';
    const load = loadText.trim().split(/\s+/).slice(0, 3).map(Number);

    return {
        usage: Math.round(usage * 10) / 10,
        cores: cores.map(c => Math.round(c)),
        count: now.cores.length,
        model,
        load,
        temperature: temperature(),
    };
}

function temperature() {
    // Önce k10temp/coretemp gibi anlamlı hwmon girdilerini dene.
    const preferred = ['k10temp', 'coretemp', 'zenpower', 'acpitz'];
    const hwmonRoot = '/sys/class/hwmon';

    const candidates = [];
    for (const entry of listDir(hwmonRoot)) {
        const base = `${hwmonRoot}/${entry}`;
        const name = (readText(`${base}/name`) ?? '').trim();
        const value = readText(`${base}/temp1_input`);
        if (value === null)
            continue;
        const celsius = Number(value.trim()) / 1000;
        if (!Number.isFinite(celsius))
            continue;
        candidates.push({ name, celsius });
    }

    for (const wanted of preferred) {
        const hit = candidates.find(c => c.name === wanted);
        if (hit)
            return Math.round(hit.celsius);
    }
    return candidates.length ? Math.round(candidates[0].celsius) : null;
}

export function memory() {
    const text = readText('/proc/meminfo');
    if (!text)
        return null;

    const values = {};
    for (const line of text.split('\n')) {
        const match = line.match(/^(\w+):\s+(\d+)/);
        if (match)
            values[match[1]] = Number(match[2]) * 1024; // kB -> bayt
    }

    const total = values.MemTotal ?? 0;
    const available = values.MemAvailable ?? values.MemFree ?? 0;
    const swapTotal = values.SwapTotal ?? 0;
    const swapFree = values.SwapFree ?? 0;

    return {
        total,
        available,
        used: total - available,
        percent: total ? Math.round(((total - available) / total) * 1000) / 10 : 0,
        cached: values.Cached ?? 0,
        swapTotal,
        swapUsed: swapTotal - swapFree,
        swapPercent: swapTotal ? Math.round(((swapTotal - swapFree) / swapTotal) * 1000) / 10 : 0,
    };
}

export function disk({ path = GLib.get_home_dir() } = {}) {
    try {
        const info = Gio.File.new_for_path(path).query_filesystem_info(
            'filesystem::size,filesystem::free,filesystem::used', null);
        const size = info.get_attribute_uint64('filesystem::size');
        const free = info.get_attribute_uint64('filesystem::free');
        const used = size - free;
        return {
            path,
            total: size,
            free,
            used,
            percent: size ? Math.round((used / size) * 1000) / 10 : 0,
        };
    } catch (e) {
        return { path, total: 0, free: 0, used: 0, percent: 0, error: e.message };
    }
}

export function network() {
    const text = readText('/proc/net/dev');
    if (!text)
        return null;

    let rx = 0;
    let tx = 0;
    const interfaces = [];

    for (const line of text.split('\n').slice(2)) {
        const [rawName, rest] = line.split(':');
        if (!rest)
            continue;
        const name = rawName.trim();
        if (name === 'lo' || name.startsWith('veth') || name.startsWith('docker') || name.startsWith('br-'))
            continue;
        const cols = rest.trim().split(/\s+/).map(Number);
        rx += cols[0] ?? 0;
        tx += cols[8] ?? 0;
        interfaces.push({ name, rx: cols[0] ?? 0, tx: cols[8] ?? 0 });
    }

    const now = Date.now();
    let rxRate = 0;
    let txRate = 0;
    if (prevNet) {
        const seconds = (now - prevNet.at) / 1000;
        if (seconds > 0) {
            rxRate = Math.max(0, (rx - prevNet.rx) / seconds);
            txRate = Math.max(0, (tx - prevNet.tx) / seconds);
        }
    }
    prevNet = { at: now, rx, tx };

    return {
        rxTotal: rx,
        txTotal: tx,
        rxRate: Math.round(rxRate),
        txRate: Math.round(txRate),
        interfaces,
    };
}

export function uptime() {
    const text = readText('/proc/uptime');
    const seconds = text ? Number(text.trim().split(/\s+/)[0]) : 0;
    return {
        seconds: Math.round(seconds),
        bootTime: Date.now() - seconds * 1000,
    };
}

export function host() {
    const release = readText('/etc/os-release') ?? '';
    const pretty = release.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
    return {
        hostname: GLib.get_host_name(),
        user: GLib.get_user_name(),
        realName: GLib.get_real_name(),
        os: pretty ? pretty[1] : 'Linux',
        kernel: (readText('/proc/sys/kernel/osrelease') ?? '').trim(),
        desktop: GLib.getenv('XDG_CURRENT_DESKTOP') ?? '',
    };
}

/** Tek çağrıda tüm sistem anlık görüntüsü — widget başına ayrı IPC'den ucuz. */
export function snapshot() {
    return {
        cpu: cpu(),
        memory: memory(),
        disk: disk(),
        network: network(),
        uptime: uptime(),
        host: host(),
    };
}
