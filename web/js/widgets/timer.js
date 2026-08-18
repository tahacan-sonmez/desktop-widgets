/* Zamanlayıcı ve Pomodoro — halka geri sayım. */
(function () {
  'use strict';
  const { define, el, svg, fmt, scheduler } = window.Widgets;

  const R = 44;
  const C = 2 * Math.PI * R;

  define({
    type: 'timer',
    name: 'Zamanlayıcı',
    icon: '⏱️',
    category: 'Araçlar',
    description: 'Pomodoro ve serbest geri sayım.',
    sizes: ['small', 'medium'],
    accent: '#ff453a',

    settings(ctx) {
      const minutes = ctx.config.minutes || 25;
      ctx.root.appendChild(el('div', { class: 'setting-row' }, [
        el('label', { text: 'Varsayılan süre' }),
        el('div', { class: 'chip-row' }, [5, 10, 15, 25, 45, 60].map((value) =>
          el('button', {
            class: `chip${minutes === value ? ' active' : ''}`,
            text: `${value} dk`,
            onclick: () => { ctx.save({ minutes: value }); ctx.close(); },
          }))),
      ]));
    },

    mount(ctx) {
      ctx.root.classList.add('timer');

      const total = (ctx.config.minutes || 25) * 60;
      let remaining = total;
      let endsAt = null;     // çalışırken hedef zaman damgası

      const dial = svg(`
        <svg class="timer-ring" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="${R}" class="ring-track"/>
          <circle cx="50" cy="50" r="${R}" class="ring-fill" stroke="var(--accent)"
                  stroke-dasharray="${C}" stroke-dashoffset="0"
                  transform="rotate(-90 50 50)" stroke-linecap="round"/>
        </svg>
      `);
      const fill = dial.querySelector('.ring-fill');
      const readout = el('div', { class: 'timer-readout' });

      const startStop = el('button', {
        class: 'w-btn w-btn--primary', 'data-interactive': '', text: 'Başlat',
      });
      const reset = el('button', {
        class: 'w-btn', 'data-interactive': '', text: 'Sıfırla',
      });

      // Orta boyda referanstaki düzen: solda büyük sayaç, sağda düğmeler.
      // Küçükte halka + altında düğmeler.
      if (ctx.size === 'small') {
        ctx.root.append(
          el('div', { class: 'timer-dial' }, [dial, readout]),
          el('div', { class: 'timer-actions' }, [startStop, reset])
        );
      } else {
        ctx.root.classList.add('timer--row');
        ctx.root.append(
          el('div', { class: 'timer-lead' }, [
            el('span', { class: 'timer-glyph', text: '⏱' }),
            readout,
          ]),
          el('div', { class: 'timer-actions' }, [startStop, reset])
        );
      }

      function paint() {
        if (endsAt !== null) remaining = Math.max(0, (endsAt - Date.now()) / 1000);

        readout.textContent = fmt.clock(remaining);
        fill.style.strokeDashoffset = C * (1 - remaining / total);

        const done = remaining <= 0;
        ctx.root.classList.toggle('done', done);
        if (done && endsAt !== null) {
          endsAt = null;
          startStop.textContent = 'Başlat';
          readout.textContent = 'Bitti';
        }
      }

      startStop.addEventListener('click', () => {
        if (endsAt === null) {
          if (remaining <= 0) remaining = total;
          endsAt = Date.now() + remaining * 1000;
          startStop.textContent = 'Duraklat';
        } else {
          remaining = Math.max(0, (endsAt - Date.now()) / 1000);
          endsAt = null;
          startStop.textContent = 'Devam';
        }
        paint();
      });

      reset.addEventListener('click', () => {
        endsAt = null;
        remaining = total;
        startStop.textContent = 'Başlat';
        ctx.root.classList.remove('done');
        paint();
      });

      paint();
      return scheduler.every(0.25, paint, { immediate: false });
    },
  });
})();
