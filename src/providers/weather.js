//
// Hava durumu — Open-Meteo (API anahtarı gerektirmez).
// Konum sırası: kullanıcı ayarı > şehir adıyla coğrafi kodlama > IP tahmini.
//

import { httpGetJson, memoize } from './util.js';
import { read as readSettings } from './store.js';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR = 'https://air-quality-api.open-meteo.com/v1/air-quality';
// Ücretsiz IP konum servisleri hızla oran sınırına takılıyor; sırayla deneniyor.
const IP_PROVIDERS = [
    {
        url: 'https://ipwho.is/',
        parse: (d) => d.success === false ? null : {
            latitude: d.latitude, longitude: d.longitude,
            name: d.city || d.region, country: d.country,
        },
    },
    {
        url: 'https://ipapi.co/json/',
        parse: (d) => ({
            latitude: d.latitude, longitude: d.longitude,
            name: d.city || d.region, country: d.country_name,
        }),
    },
];

async function locateByIp() {
    const failures = [];

    for (const provider of IP_PROVIDERS) {
        try {
            const parsed = provider.parse(await httpGetJson(provider.url));
            if (parsed && typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
                return {
                    latitude: parsed.latitude,
                    longitude: parsed.longitude,
                    name: parsed.name || 'Konumum',
                    country: parsed.country || '',
                    source: 'ip',
                };
            }
            failures.push(`${provider.url}: geçersiz yanıt`);
        } catch (e) {
            failures.push(e.message);
        }
    }

    throw new Error(`Konum bulunamadı — ayarlardan şehir seçin. (${failures.join('; ')})`);
}

async function locateByName(city) {
    const url = `${GEOCODE}?name=${encodeURIComponent(city)}&count=1&language=tr&format=json`;
    const data = await httpGetJson(url);
    const hit = data.results?.[0];
    if (!hit)
        throw new Error(`Şehir bulunamadı: ${city}`);
    return {
        latitude: hit.latitude,
        longitude: hit.longitude,
        name: hit.name,
        country: hit.country ?? '',
        source: 'geocode',
    };
}

const resolveLocation = memoize(3600, async ({ city } = {}) => {
    if (city)
        return locateByName(city);

    const settings = readSettings({ file: 'settings.json' }) ?? {};
    const weather = settings.weather ?? {};

    if (typeof weather.latitude === 'number' && typeof weather.longitude === 'number') {
        return {
            latitude: weather.latitude,
            longitude: weather.longitude,
            name: weather.name ?? 'Konumum',
            country: weather.country ?? '',
            source: 'settings',
        };
    }
    if (weather.city)
        return locateByName(weather.city);

    return locateByIp();
});

/** Şehir arama — ayarlar arayüzü için. */
export async function search({ query }) {
    if (!query || query.trim().length < 2)
        return [];
    const url = `${GEOCODE}?name=${encodeURIComponent(query)}&count=8&language=tr&format=json`;
    const data = await httpGetJson(url);
    return (data.results ?? []).map(r => ({
        name: r.name,
        admin: r.admin1 ?? '',
        country: r.country ?? '',
        latitude: r.latitude,
        longitude: r.longitude,
    }));
}

export const current = memoize(600, async (params = {}) => {
    const location = await resolveLocation(params);
    const units = params.units === 'imperial' ? 'fahrenheit' : 'celsius';

    const url = `${FORECAST}?latitude=${location.latitude}&longitude=${location.longitude}` +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,' +
        'precipitation,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl' +
        '&hourly=temperature_2m,weather_code,precipitation_probability' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,' +
        'uv_index_max,precipitation_probability_max' +
        `&temperature_unit=${units}&wind_speed_unit=kmh&timezone=auto&forecast_days=7`;

    const data = await httpGetJson(url);

    // Şu andan itibaren 12 saatlik dilim.
    //
    // current.time 15 dakikalık adımlarla gelebiliyor ("10:15") ama saatlik
    // dizi tam saatlerde ("10:00"). Doğrudan indexOf araması bu yüzden çoğu
    // dakikada -1 dönüyor ve dilim gece yarısından başlıyordu; onun yerine
    // şu anı kapsayan saat bloğu bulunuyor.
    const nowMs = Date.parse(data.current?.time);
    const hourly = data.hourly ?? {};
    const times = hourly.time ?? [];

    let startIndex = 0;
    for (let i = 0; i < times.length; i++) {
        if (Date.parse(times[i]) > nowMs)
            break;
        startIndex = i;
    }

    const hours = times.slice(startIndex, startIndex + 12).map((time, i) => ({
        time,
        temperature: hourly.temperature_2m?.[startIndex + i],
        code: hourly.weather_code?.[startIndex + i],
        precipitation: hourly.precipitation_probability?.[startIndex + i],
    }));

    const daily = data.daily ?? {};
    const days = (daily.time ?? []).map((date, i) => ({
        date,
        code: daily.weather_code?.[i],
        max: daily.temperature_2m_max?.[i],
        min: daily.temperature_2m_min?.[i],
        sunrise: daily.sunrise?.[i],
        sunset: daily.sunset?.[i],
        uv: daily.uv_index_max?.[i],
        precipitation: daily.precipitation_probability_max?.[i],
    }));

    // Open-Meteo'nun is_day alanı önbelleklenmiş olabiliyor ve gece yarısı
    // gündüz raporlayabiliyor; gün doğumu/batımıyla karşılaştırmak güvenilir.
    // Tüm zaman damgaları timezone=auto ile yerel olduğundan aynı biçimde
    // ayrıştırılıyor.
    const today = days[0];
    const isDay = (today?.sunrise && today?.sunset && Number.isFinite(nowMs))
        ? (nowMs >= Date.parse(today.sunrise) && nowMs < Date.parse(today.sunset))
        : data.current?.is_day === 1;

    return {
        location,
        unit: units === 'fahrenheit' ? '°F' : '°C',
        updatedAt: Date.now(),
        current: {
            temperature: data.current?.temperature_2m,
            feelsLike: data.current?.apparent_temperature,
            humidity: data.current?.relative_humidity_2m,
            code: data.current?.weather_code,
            isDay,
            wind: data.current?.wind_speed_10m,
            windDirection: data.current?.wind_direction_10m,
            pressure: data.current?.pressure_msl,
            precipitation: data.current?.precipitation,
        },
        hours,
        days,
    };
});

export const airQuality = memoize(1800, async (params = {}) => {
    const location = await resolveLocation(params);
    const url = `${AIR}?latitude=${location.latitude}&longitude=${location.longitude}` +
        '&current=us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto';
    const data = await httpGetJson(url);
    return {
        location,
        aqi: data.current?.us_aqi ?? null,
        pm25: data.current?.pm2_5 ?? null,
        pm10: data.current?.pm10 ?? null,
        ozone: data.current?.ozone ?? null,
        no2: data.current?.nitrogen_dioxide ?? null,
    };
});
