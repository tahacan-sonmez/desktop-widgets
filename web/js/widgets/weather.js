/* Hava Durumu — anlık kart, saatlik/günlük tahmin ve hava kalitesi. */
(function () {
  'use strict';
  const { define, call, el, fmt, scheduler } = window.Widgets;

  // WMO hava kodu -> ikon ve Türkçe açıklama
  const CODES = {
    0:  ['☀️', '🌙', 'Açık'],
    1:  ['🌤️', '🌙', 'Az bulutlu'],
    2:  ['⛅', '☁️', 'Parçalı bulutlu'],
    3:  ['☁️', '☁️', 'Kapalı'],
    45: ['🌫️', '🌫️', 'Sisli'],
    48: ['🌫️', '🌫️', 'Kırağılı sis'],
    51: ['🌦️', '🌦️', 'Hafif çisenti'],
    53: ['🌦️', '🌦️', 'Çisenti'],
    55: ['🌧️', '🌧️', 'Yoğun çisenti'],
    61: ['🌦️', '🌦️', 'Hafif yağmur'],
    63: ['🌧️', '🌧️', 'Yağmurlu'],
    65: ['🌧️', '🌧️', 'Şiddetli yağmur'],
    66: ['🌨️', '🌨️', 'Dondurucu yağmur'],
    71: ['🌨️', '🌨️', 'Hafif kar'],
    73: ['❄️', '❄️', 'Kar yağışlı'],
    75: ['❄️', '❄️', 'Yoğun kar'],
    77: ['🌨️', '🌨️', 'Kar taneleri'],
    80: ['🌦️', '🌦️', 'Sağanak'],
    81: ['🌧️', '🌧️', 'Kuvvetli sağanak'],
    82: ['⛈️', '⛈️', 'Şiddetli sağanak'],
    85: ['🌨️', '🌨️', 'Kar sağanağı'],
    86: ['❄️', '❄️', 'Yoğun kar sağanağı'],
    95: ['⛈️', '⛈️', 'Gök gürültülü'],
    96: ['⛈️', '⛈️', 'Dolulu fırtına'],
    99: ['⛈️', '⛈️', 'Şiddetli dolu'],
  };

  const describe = (code, isDay) => CODES[code] || ['❓', '❓', 'Bilinmiyor'];
  const icon = (code, isDay) => describe(code)[isDay === false ? 1 : 0];
  const label = (code) => describe(code)[2];

  /** Ortak konum ayarı arayüzü — üç hava widget'ı da bunu kullanır. */
  function locationSettings(ctx) {
    const input = el('input', {
      type: 'search',
      placeholder: 'Şehir arayın (boş bırakırsanız IP\'den bulunur)',
      value: ctx.config.city || '',
    });
    const results = el('div', { class: 'chip-row' });

    let timer = null;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const query = input.value.trim();
      results.innerHTML = '';
      if (query.length < 2) return;
      timer = setTimeout(() => {
        call('weather.search', { query }).then((hits) => {
          results.innerHTML = '';
          for (const hit of hits) {
            results.appendChild(el('button', {
              class: 'chip',
              text: `${hit.name}${hit.admin ? `, ${hit.admin}` : ''} · ${hit.country}`,
              onclick: () => { ctx.save({ city: hit.name }); ctx.close(); },
            }));
          }
        }).catch((e) => {
          results.appendChild(el('span', { class: 'setting-hint', text: e.message }));
        });
      }, 350);
    });

    ctx.root.append(
      el('div', { class: 'setting-row' }, [
        el('label', { text: 'Konum' }), input, results,
        el('span', {
          class: 'setting-hint',
          text: 'Konum boş bırakılırsa IP adresine göre tahmin edilir. Veri kaynağı: Open-Meteo.',
        }),
      ]),
      el('div', { class: 'setting-row' }, [
        el('label', { text: 'Birim' }),
        el('div', { class: 'size-choices' }, [
          el('button', {
            class: `size-choice${ctx.config.units !== 'imperial' ? ' active' : ''}`,
            text: '°C', onclick: () => { ctx.save({ units: 'metric' }); ctx.close(); },
          }),
          el('button', {
            class: `size-choice${ctx.config.units === 'imperial' ? ' active' : ''}`,
            text: '°F', onclick: () => { ctx.save({ units: 'imperial' }); ctx.close(); },
          }),
        ]),
      ])
    );
  }

  const params = (ctx) => ({ city: ctx.config.city || undefined, units: ctx.config.units });

  /** Ortak yükleme sarmalayıcısı: iskelet, hata mesajı, periyodik tazeleme. */
  function weatherLoader(ctx, seconds, method, draw) {
    ctx.root.appendChild(el('div', { class: 'widget-loading', text: 'Yükleniyor…' }));

    const refresh = () => call(method, params(ctx))
      .then((data) => {
        ctx.root.innerHTML = '';
        // Kart zemini gökyüzünü izler: gündüz mavi, gece lacivert.
        if (data.current)
          ctx.node.classList.toggle('is-night', data.current.isDay === false);
        draw(data);
      })
      .catch((error) => {
        ctx.root.innerHTML = '';
        ctx.root.appendChild(el('div', { class: 'widget-error' }, [
          el('div', { text: 'Hava durumu alınamadı' }),
          el('small', { text: error.message }),
        ]));
      });

    return scheduler.every(seconds, refresh);
  }

  // --------------------------------------------------------------- Anlık

  define({
    type: 'weather-now',
    surface: 'weather',
    name: 'Hava Durumu',
    icon: '🌤️',
    category: 'Hava',
    description: 'Anlık sıcaklık, hissedilen ve günün aralığı.',
    sizes: ['small', 'medium'],
    settings: locationSettings,

    mount(ctx) {
      ctx.root.classList.add('weather-now');

      return weatherLoader(ctx, 900, 'weather.current', (data) => {
        const now = data.current;
        const today = data.days[0] || {};

        // Üstte şehir, ortada kocaman derece ve gün aralığı, altta durum.
        ctx.root.append(
          el('div', { class: 'wn-city', text: data.location.name }),
          el('div', { class: 'wn-temp', text: `${Math.round(now.temperature)}°` }),
          el('div', { class: 'wn-range', text:
            `Y: ${Math.round(today.max)}  D: ${Math.round(today.min)}` }),
          el('div', { class: 'wn-foot' }, [
            el('span', { class: 'wn-icon', text: icon(now.code, now.isDay) }),
            el('span', { class: 'wn-desc', text: label(now.code) }),
          ])
        );
      });
    },
  });

  // -------------------------------------------------------------- Tahmin

  define({
    type: 'weather-forecast',
    surface: 'weather',
    name: 'Hava Tahmini',
    icon: '🌦️',
    category: 'Hava',
    description: 'Saatlik ve 7 günlük tahmin.',
    sizes: ['medium', 'large'],
    settings: locationSettings,

    mount(ctx) {
      ctx.root.classList.add('weather-forecast');

      return weatherLoader(ctx, 900, 'weather.current', (data) => {
        const now = data.current;

        // Saatlik ikonlar bugünün gün doğumu/batımına göre gündüz-gece seçiliyor.
        const today = data.days[0] || {};
        const sunrise = today.sunrise ? new Date(today.sunrise).getHours() : 6;
        const sunset = today.sunset ? new Date(today.sunset).getHours() : 20;
        const isDaylight = (date) => {
          const h = date.getHours();
          return h >= sunrise && h < sunset;
        };

        const hourly = el('div', { class: 'wf-hours' },
          data.hours.slice(0, 6).map((hour, index) => {
            const at = new Date(hour.time);
            return el('div', { class: 'wf-hour' }, [
              el('span', {
                class: 'wf-hour-label',
                text: index === 0 ? 'Şimdi' : fmt.time(at, { hour: '2-digit' }),
              }),
              el('span', { class: 'wf-hour-icon', text: icon(hour.code, isDaylight(at)) }),
              el('span', { class: 'wf-hour-temp', text: `${Math.round(hour.temperature)}°` }),
            ]);
          }));

        ctx.root.append(
          el('div', { class: 'wf-head' }, [
            el('div', {}, [
              el('div', { class: 'wf-city', text: data.location.name }),
              el('div', { class: 'wf-desc', text: label(now.code) }),
            ]),
            el('div', { class: 'wf-now' }, [
              el('span', { class: 'wf-icon', text: icon(now.code, now.isDay) }),
              el('span', { class: 'wf-temp', text: `${Math.round(now.temperature)}${data.unit}` }),
            ]),
          ]),
          hourly
        );

        if (ctx.size === 'large') {
          // Çubuk ölçeği haftanın tamamına göre normalize edilir.
          const lows = data.days.map((d) => d.min);
          const highs = data.days.map((d) => d.max);
          const floor = Math.min.apply(null, lows);
          const ceiling = Math.max.apply(null, highs);
          const span = Math.max(1, ceiling - floor);

          ctx.root.appendChild(el('div', { class: 'wf-days' },
            data.days.map((day, index) => el('div', { class: 'wf-day' }, [
              el('span', { class: 'wf-day-label', text: index === 0 ? 'Bugün' : fmt.weekday(new Date(day.date), 'short') }),
              el('span', { class: 'wf-day-icon', text: icon(day.code) }),
              el('span', { class: 'wf-day-low', text: `${Math.round(day.min)}°` }),
              el('span', { class: 'wf-day-bar' }, [
                el('span', {
                  class: 'wf-day-fill',
                  style: {
                    left: `${((day.min - floor) / span) * 100}%`,
                    width: `${Math.max(6, ((day.max - day.min) / span) * 100)}%`,
                  },
                }),
              ]),
              el('span', { class: 'wf-day-high', text: `${Math.round(day.max)}°` }),
            ]))));
        }
      });
    },
  });

  // ------------------------------------------------------- Hava kalitesi

  // Renk doğrudan yazılmıyor: açık temada sarı/yeşil beyaz kartta okunmuyor,
  // bu yüzden her bant bir CSS anahtarına bağlanıp temaya göre koyulaştırılıyor.
  const AQI_BANDS = [
    [50,  'İyi', 'good'],
    [100, 'Orta', 'moderate'],
    [150, 'Hassas gruplar için sağlıksız', 'sensitive'],
    [200, 'Sağlıksız', 'unhealthy'],
    [300, 'Çok sağlıksız', 'very'],
    [Infinity, 'Tehlikeli', 'hazardous'],
  ];

  define({
    type: 'air-quality',
    name: 'Hava Kalitesi',
    icon: '🍃',
    category: 'Hava',
    description: 'US AQI, PM2.5 ve PM10.',
    sizes: ['small', 'medium'],
    settings: locationSettings,

    mount(ctx) {
      ctx.root.classList.add('air');

      return weatherLoader(ctx, 1800, 'weather.airQuality', (data) => {
        const aqi = data.aqi;
        const band = AQI_BANDS.find(([limit]) => aqi !== null && aqi <= limit) || AQI_BANDS[0];
        const ratio = aqi === null ? 0 : Math.min(1, aqi / 300);

        ctx.root.append(
          el('div', { class: 'widget-title', text: 'Hava Kalitesi' }),
          el('div', { class: 'air-value', text: aqi === null ? '—' : Math.round(aqi) }),
          el('div', { class: `air-band air-band--${band[2]}`, text: band[1] }),
          el('div', { class: 'air-scale' }, [
            el('div', {
              class: 'air-marker',
              style: { left: `${ratio * 100}%`, background: `var(--aqi-${band[2]})` },
            }),
          ]),
          el('div', { class: 'air-detail' }, [
            el('span', { text: `PM2.5 ${fmt.number(data.pm25, 1)}` }),
            el('span', { text: `PM10 ${fmt.number(data.pm10, 1)}` }),
          ])
        );
      });
    },
  });
})();
