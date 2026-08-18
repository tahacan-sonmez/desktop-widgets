/* Dünya Saati — birden çok şehir, mini gündüz/gece kadranıyla. */
(function () {
  'use strict';
  const { define, el, scheduler } = window.Widgets;

  const DEFAULT_ZONES = [
    { label: 'İstanbul', zone: 'Europe/Istanbul' },
    { label: 'Londra', zone: 'Europe/London' },
    { label: 'New York', zone: 'America/New_York' },
    { label: 'Tokyo', zone: 'Asia/Tokyo' },
  ];

  const KNOWN_ZONES = [
    'Europe/Istanbul', 'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'Europe/Moscow',
    'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Sao_Paulo',
    'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore',
    'Australia/Sydney', 'Africa/Cairo', 'UTC',
  ];

  /** Verilen saat diliminde yerel saat bileşenlerini çıkarır. */
  function partsIn(zone, date) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short',
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return { hour: Number(map.hour) % 24, minute: Number(map.minute), weekday: map.weekday };
  }

  /** Yerel günden kaç gün ileri/geri olduğu (+1 / -1 rozeti için). */
  function dayOffset(zone, date) {
    const iso = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(date);
    const there = new Date(`${iso(zone)}T00:00:00Z`);
    const here = new Date(`${iso(Intl.DateTimeFormat().resolvedOptions().timeZone)}T00:00:00Z`);
    return Math.round((there - here) / 86400000);
  }

  define({
    type: 'world-clock',
    surface: 'card',
    name: 'Dünya Saati',
    icon: '🌍',
    category: 'Saat ve Tarih',
    description: 'Seçtiğiniz şehirlerde yerel saat.',
    sizes: ['medium', 'large'],

    settings(ctx) {
      const zones = ctx.config.zones || DEFAULT_ZONES;
      const row = el('div', { class: 'setting-row' }, [
        el('label', { text: 'Saat dilimleri' }),
        el('div', { class: 'chip-row' }, KNOWN_ZONES.map((zone) => {
          const active = zones.some((z) => z.zone === zone);
          return el('button', {
            class: `chip${active ? ' active' : ''}`,
            text: zone.split('/').pop().replace(/_/g, ' '),
            onclick(event) {
              const next = active
                ? zones.filter((z) => z.zone !== zone)
                : zones.concat([{ label: zone.split('/').pop().replace(/_/g, ' '), zone }]);
              ctx.save({ zones: next });
              event.target.classList.toggle('active');
              ctx.close();
            },
          });
        })),
      ]);
      ctx.root.appendChild(row);
    },

    mount(ctx) {
      // Orta boy kartta başlıkla birlikte ancak üç satır sığıyor; fazlası
      // kartın altından taşıp kırpılıyordu.
      const limit = ctx.size === 'large' ? 7 : 3;
      const zones = (ctx.config.zones || DEFAULT_ZONES).slice(0, limit);
      ctx.root.classList.add('worldclock');

      const rows = zones.map((entry) => {
        const time = el('div', { class: 'wc-time' });
        const offset = el('div', { class: 'wc-offset' });
        const orb = el('div', { class: 'wc-orb' });
        const node = el('div', { class: 'wc-row' }, [
          orb,
          el('div', { class: 'wc-label' }, [
            el('div', { class: 'wc-city', text: entry.label }),
            offset,
          ]),
          time,
        ]);
        return { entry, node, time, offset, orb };
      });

      ctx.root.append(
        el('div', { class: 'widget-title', text: 'Dünya Saati' }),
        el('div', { class: 'wc-list' }, rows.map((r) => r.node))
      );

      const stop = scheduler.every(1, () => {
        const now = new Date();
        for (const row of rows) {
          const { hour, minute } = partsIn(row.entry.zone, now);
          row.time.textContent = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

          const delta = dayOffset(row.entry.zone, now);
          row.offset.textContent = delta === 0 ? 'bugün' : (delta > 0 ? 'yarın' : 'dün');

          // Basit gündüz/gece göstergesi: 06:00–19:00 arası gündüz.
          const day = hour >= 6 && hour < 19;
          row.orb.classList.toggle('night', !day);
          row.orb.textContent = day ? '☀' : '☾';
        }
      });

      return stop;
    },
  });
})();
