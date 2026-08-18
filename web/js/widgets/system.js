/* Sistem — CPU, bellek, disk, ağ ve makine bilgisi. */
(function () {
  'use strict';
  const { define, call, el, svg, fmt, scheduler } = window.Widgets;

  /** Yüzde halkası: küçük, tekrar kullanılabilir gösterge. */
  function gauge(label, accent) {
    const R = 40;
    const C = 2 * Math.PI * R;
    const node = svg(`
      <svg class="gauge" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="${R}" class="gauge-track"/>
        <circle cx="50" cy="50" r="${R}" class="gauge-fill"
                stroke="${accent}" stroke-dasharray="${C}" stroke-dashoffset="${C}"
                transform="rotate(-90 50 50)" stroke-linecap="round"/>
        <text x="50" y="47" class="gauge-value" text-anchor="middle">—</text>
        <text x="50" y="66" class="gauge-label" text-anchor="middle">${label}</text>
      </svg>
    `);
    const fill = node.querySelector('.gauge-fill');
    const value = node.querySelector('.gauge-value');
    return {
      node,
      set(percent, text) {
        const clamped = Math.min(100, Math.max(0, percent || 0));
        fill.style.strokeDashoffset = C * (1 - clamped / 100);
        value.textContent = text !== undefined ? text : `${Math.round(clamped)}`;
      },
    };
  }

  define({
    type: 'system',
    name: 'Sistem',
    icon: '📊',
    category: 'Sistem',
    description: 'CPU, RAM, disk kullanımı ve ağ hızı.',
    sizes: ['medium', 'large'],
    accent: '#0a84ff',

    mount(ctx) {
      ctx.root.classList.add('system');

      const cpuGauge = gauge('CPU', '#0a84ff');
      const memGauge = gauge('RAM', '#bf5af0');
      const diskGauge = gauge('Disk', '#30d158');

      const down = el('span', { class: 'sys-net-value', text: '—' });
      const up = el('span', { class: 'sys-net-value', text: '—' });
      const footer = el('div', { class: 'sys-footer' });

      ctx.root.append(
        el('div', { class: 'sys-gauges' }, [cpuGauge.node, memGauge.node, diskGauge.node]),
        el('div', { class: 'sys-net' }, [
          el('span', { class: 'sys-net-item' }, [el('span', { text: '↓' }), down]),
          el('span', { class: 'sys-net-item' }, [el('span', { text: '↑' }), up]),
        ]),
        footer
      );

      let cores = null;
      if (ctx.size === 'large') {
        cores = el('div', { class: 'sys-cores' });
        ctx.root.insertBefore(cores, footer);
      }

      return scheduler.every(2, () => {
        call('system.snapshot').then((data) => {
          cpuGauge.set(data.cpu.usage);
          memGauge.set(data.memory.percent);
          diskGauge.set(data.disk.percent);

          down.textContent = fmt.rate(data.network.rxRate);
          up.textContent = fmt.rate(data.network.txRate);

          const bits = [
            `${fmt.bytes(data.memory.used)} / ${fmt.bytes(data.memory.total)}`,
            `${fmt.duration(data.uptime.seconds)} açık`,
          ];
          if (data.cpu.temperature !== null) bits.unshift(`${data.cpu.temperature}°C`);
          footer.textContent = bits.join(' · ');

          if (cores) {
            // Çekirdek sayısı sabit; düğümleri bir kez kurup sonra güncelliyoruz.
            if (cores.children.length !== data.cpu.cores.length) {
              cores.innerHTML = '';
              for (let i = 0; i < data.cpu.cores.length; i++)
                cores.appendChild(el('span', { class: 'sys-core' },
                  [el('span', { class: 'sys-core-fill' })]));
            }
            data.cpu.cores.forEach((usage, i) => {
              const bar = cores.children[i].firstElementChild;
              bar.style.height = `${Math.max(3, usage)}%`;
              bar.style.background = usage > 80 ? 'var(--red)'
                : usage > 50 ? 'var(--orange)' : 'var(--accent)';
            });
          }
        }).catch((error) => { footer.textContent = error.message; });
      });
    },
  });

  // ------------------------------------------------------------ Hakkında

  define({
    type: 'host',
    name: 'Bu Bilgisayar',
    icon: '💻',
    category: 'Sistem',
    description: 'Makine adı, dağıtım, çekirdek ve çalışma süresi.',
    sizes: ['small', 'medium'],

    mount(ctx) {
      ctx.root.classList.add('host');
      const rows = el('div', { class: 'host-rows' });
      ctx.root.append(el('div', { class: 'widget-title', text: 'Bu Bilgisayar' }), rows);

      return scheduler.every(60, () => {
        Promise.all([call('system.host'), call('system.uptime')])
          .then(([host, uptime]) => {
            rows.innerHTML = '';
            const entries = [
              ['Ad', host.hostname],
              ['Sistem', host.os],
              ['Çekirdek', host.kernel],
              ['Açık', fmt.duration(uptime.seconds)],
            ];
            for (const [key, value] of entries) {
              rows.appendChild(el('div', { class: 'host-row' }, [
                el('span', { class: 'host-key', text: key }),
                el('span', { class: 'host-value', text: value, title: value }),
              ]));
            }
          })
          .catch((error) => { rows.textContent = error.message; });
      });
    },
  });
})();
