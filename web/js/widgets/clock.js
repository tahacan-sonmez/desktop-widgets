/* Saat — macOS tarzı analog kadran + dijital alt satır. */
(function () {
  'use strict';
  const { define, el, svg, fmt, scheduler } = window.Widgets;

  function face() {
    const ticks = [];
    for (let i = 0; i < 60; i++) {
      const major = i % 5 === 0;
      const angle = (i * 6) * Math.PI / 180;
      const outer = 46;
      const inner = major ? 39 : 43;
      ticks.push(`<line x1="${50 + Math.sin(angle) * inner}" y1="${50 - Math.cos(angle) * inner}"
        x2="${50 + Math.sin(angle) * outer}" y2="${50 - Math.cos(angle) * outer}"
        stroke="currentColor" stroke-width="${major ? 2 : 1}"
        stroke-opacity="${major ? .75 : .28}" stroke-linecap="round"/>`);
    }

    return svg(`
      <svg class="clock-face" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="48" class="clock-rim"/>
        ${ticks.join('')}
        <line class="hand hand-hour"   x1="50" y1="55" x2="50" y2="26" stroke-linecap="round"/>
        <line class="hand hand-minute" x1="50" y1="57" x2="50" y2="14" stroke-linecap="round"/>
        <line class="hand hand-second" x1="50" y1="60" x2="50" y2="12" stroke-linecap="round"/>
        <circle cx="50" cy="50" r="3.2" class="clock-pin"/>
        <circle cx="50" cy="50" r="1.4" class="clock-pin-inner"/>
      </svg>
    `);
  }

  define({
    type: 'clock',
    surface: 'card',
    name: 'Saat',
    icon: '🕐',
    category: 'Saat ve Tarih',
    description: 'Akıcı akrepli analog kadran.',
    sizes: ['small', 'medium'],

    mount(ctx) {
      const dial = face();
      const digital = el('div', { class: 'clock-digital' });
      const zone = el('div', { class: 'clock-zone' });

      ctx.root.classList.add('clock');
      ctx.root.append(dial, el('div', { class: 'clock-meta' }, [digital, zone]));

      const hour = dial.querySelector('.hand-hour');
      const minute = dial.querySelector('.hand-minute');
      const second = dial.querySelector('.hand-second');

      // Kesintisiz akış için kesirli saat/dakika kullanılıyor.
      const stop = scheduler.every(1 / 10, () => {
        const now = new Date();
        const ms = now.getMilliseconds() / 1000;
        const s = now.getSeconds() + ms;
        const m = now.getMinutes() + s / 60;
        const h = (now.getHours() % 12) + m / 60;

        hour.setAttribute('transform', `rotate(${h * 30} 50 50)`);
        minute.setAttribute('transform', `rotate(${m * 6} 50 50)`);
        second.setAttribute('transform', `rotate(${s * 6} 50 50)`);

        digital.textContent = fmt.time(now, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        zone.textContent = fmt.date(now, { weekday: 'long', day: 'numeric', month: 'long' });
      });

      return stop;
    },
  });
})();
