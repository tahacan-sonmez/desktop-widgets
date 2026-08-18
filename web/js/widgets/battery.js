/* Piller — macOS tarzı halka gösterge. */
(function () {
  'use strict';
  const { define, call, el, svg, fmt, scheduler } = window.Widgets;

  const RADIUS = 42;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  function ring() {
    return svg(`
      <svg class="battery-ring" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="${RADIUS}" class="ring-track"/>
        <circle cx="50" cy="50" r="${RADIUS}" class="ring-fill"
                stroke-dasharray="${CIRCUMFERENCE}" stroke-dashoffset="${CIRCUMFERENCE}"
                transform="rotate(-90 50 50)" stroke-linecap="round"/>
      </svg>
    `);
  }

  function color(percent, charging) {
    if (charging) return 'var(--green)';
    if (percent <= 10) return 'var(--red)';
    if (percent <= 25) return 'var(--orange)';
    return 'var(--green)';
  }

  // ------------------------------------------------- Aygıt pilleri (halka sırası)

  const SMALL_R = 26;
  const SMALL_C = 2 * Math.PI * SMALL_R;

  function deviceRing(device) {
    const node = svg(`
      <svg class="bat-ring" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="${SMALL_R}" class="ring-track" stroke-width="5"/>
        <circle cx="32" cy="32" r="${SMALL_R}" class="ring-fill" stroke-width="5"
                stroke-dasharray="${SMALL_C}" stroke-dashoffset="${SMALL_C}"
                transform="rotate(-90 32 32)" stroke-linecap="round"/>
      </svg>
    `);
    const fill = node.querySelector('.ring-fill');
    fill.style.stroke = color(device.percent, device.charging);
    fill.style.strokeDashoffset = SMALL_C * (1 - device.percent / 100);

    // Ayrıntı (ör. AirPods'ta sol/sağ) ipucunda; halka altında yalnızca yüzde.
    const tip = device.detail ? `${device.name} — ${device.detail}` : device.name;

    return el('div', { class: 'bat-cell', title: tip }, [
      el('div', { class: 'bat-dial' }, [node, el('span', { class: 'bat-icon', text: device.icon })]),
      el('span', { class: 'bat-percent' }, [
        device.charging ? el('span', { class: 'bat-bolt', text: '⚡' }) : null,
        el('span', { text: `%${device.percent}` }),
      ].filter(Boolean)),
      el('span', { class: 'bat-name', text: device.name }),
    ]);
  }

  define({
    type: 'batteries',
    surface: 'card',
    name: 'Piller (Aygıtlar)',
    icon: '🔋',
    category: 'Sistem',
    description: 'Dizüstü ve pil bildiren tüm çevre birimleri tek sırada.',
    sizes: ['medium', 'wide'],

    mount(ctx) {
      ctx.root.classList.add('batteries');
      const row = el('div', { class: 'bat-row' });
      ctx.root.append(row);

      return scheduler.every(30, () => {
        call('battery.devices').then((data) => {
          row.innerHTML = '';
          if (!data.devices.length) {
            row.appendChild(el('div', { class: 'widget-error', text: 'Pil bildiren aygıt yok' }));
            return;
          }
          for (const device of data.devices)
            row.appendChild(deviceRing(device));
        }).catch((error) => {
          row.innerHTML = '';
          row.appendChild(el('div', { class: 'widget-error', text: error.message }));
        });
      });
    },
  });

  define({
    type: 'battery',
    name: 'Piller',
    icon: '🔋',
    category: 'Sistem',
    description: 'Şarj yüzdesi, kalan süre ve pil sağlığı.',
    sizes: ['small', 'medium'],

    mount(ctx) {
      ctx.root.classList.add('battery');

      const dial = ring();
      const fill = dial.querySelector('.ring-fill');
      const value = el('div', { class: 'battery-value' });
      const state = el('div', { class: 'battery-state' });
      const detail = el('div', { class: 'battery-detail' });

      ctx.root.append(
        el('div', { class: 'battery-dial' }, [dial, value]),
        state,
        detail
      );

      return scheduler.every(20, () => {
        call('battery.status').then((battery) => {
          if (!battery.present) {
            fill.style.strokeDashoffset = 0;
            fill.style.stroke = 'var(--green)';
            value.textContent = '⏻';
            state.textContent = 'Prize takılı';
            detail.textContent = 'Pil bulunamadı';
            return;
          }

          const percent = battery.percent ?? 0;
          fill.style.strokeDashoffset = CIRCUMFERENCE * (1 - percent / 100);
          fill.style.stroke = color(percent, battery.charging);

          value.textContent = `${percent}`;
          value.classList.toggle('charging', battery.charging);

          state.textContent = battery.charging ? 'Şarj oluyor'
            : battery.full ? 'Dolu'
            : 'Pilde';

          // Kalan süre ve watt, sürücünün power_now/current_now bildirmesine
          // bağlı; birçok dizüstünde ikisi de yok. O durumda pil sağlığı ve
          // çevrim sayısı gibi elde olan bilgiye düşülüyor.
          const bits = [];
          if (battery.secondsLeft && !battery.full)
            bits.push(`${fmt.duration(battery.secondsLeft)} ${battery.charging ? 'dolmasına' : 'kaldı'}`);
          if (battery.watts) bits.push(`${battery.watts} W`);

          if (!bits.length || ctx.size !== 'small') {
            if (battery.health) bits.push(`Sağlık %${battery.health}`);
            if (!bits.length && battery.cycles) bits.push(`${battery.cycles} çevrim`);
          }
          detail.textContent = bits.join(' · ') || '—';
        }).catch((error) => {
          state.textContent = 'Pil bilgisi yok';
          detail.textContent = error.message;
        });
      });
    },
  });
})();
