//
// Tüm sağlayıcıları köprüye bağlar. Web tarafı bunları
// __bridge.call('ad.metot', params) ile çağırır.
//

import * as system from './system.js';
import * as battery from './battery.js';
import * as weather from './weather.js';
import * as store from './store.js';
import * as mpris from './mpris.js';
import * as photos from './photos.js';
import * as obsidian from './obsidian.js';
import * as artwork from './artwork.js';
import * as feeds from './feeds.js';
import * as desktop from './desktop.js';

export function registerProviders(bridge, window) {
    bridge.registerNamespace('system', {
        snapshot: system.snapshot,
        cpu: system.cpu,
        memory: system.memory,
        disk: system.disk,
        network: system.network,
        uptime: system.uptime,
        host: system.host,
    });

    bridge.registerNamespace('battery', {
        status: battery.status,
        devices: battery.devices,
    });

    bridge.registerNamespace('weather', {
        current: weather.current,
        airQuality: weather.airQuality,
        search: weather.search,
    });

    bridge.registerNamespace('store', {
        read: store.read,
        write: store.write,
        remove: store.remove,
    });

    bridge.registerNamespace('mpris', {
        status: mpris.status,
        control: mpris.control,
        seek: mpris.seek,
        setVolume: mpris.setVolume,
        setShuffle: mpris.setShuffle,
        setLoop: mpris.setLoop,
    });

    bridge.registerNamespace('artwork', {
        inline: artwork.inlineArt,
        youtube: artwork.youtubeThumbnail,
    });

    bridge.registerNamespace('photos', {
        list: photos.list,
    });

    bridge.registerNamespace('obsidian', {
        vaults: obsidian.vaults,
        recent: obsidian.recent,
        dailyNote: obsidian.dailyNote,
        append: obsidian.append,
        open: obsidian.open,
    });

    bridge.registerNamespace('feeds', {
        stocks: feeds.stocks,
        crypto: feeds.crypto,
        currency: feeds.currency,
        news: feeds.news,
    });

    bridge.registerNamespace('desktop', {
        openUri: desktop.openUri,
        launchApp: desktop.launchApp,
        screen: desktop.screen,
        appearance: desktop.appearance,
        appIcon: desktop.appIcon,
        ...desktop.makeControls(window),
    });

    // Oynatıcı ve görünüm değişimlerini beklemeden bildir.
    mpris.watch(bridge);
    desktop.watchAppearance(bridge);
}
