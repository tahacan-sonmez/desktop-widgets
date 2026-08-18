/* Takvim — büyük gün kartı ve aylık ızgara. */
(function () {
  'use strict';
  const { define, el, fmt, scheduler } = window.Widgets;

  // ------------------------------------------------------------- Gün kartı

  define({
    type: 'calendar-day',
    surface: 'card',
    name: 'Takvim',
    icon: '📅',
    category: 'Saat ve Tarih',
    description: 'Bugünün günü ve tarihi.',
    sizes: ['small'],
    accent: '#ff453a',

    mount(ctx) {
      ctx.root.classList.add('calday');
      const weekday = el('div', { class: 'calday-weekday' });
      const day = el('div', { class: 'calday-number' });
      const month = el('div', { class: 'calday-month' });
      ctx.root.append(weekday, day, month);

      return scheduler.every(30, () => {
        const now = new Date();
        weekday.textContent = fmt.weekday(now).toLocaleUpperCase('tr-TR');
        day.textContent = now.getDate();
        month.textContent = fmt.date(now, { month: 'long', year: 'numeric' });
      });
    },
  });

  // ----------------------------------------------------------- Aylık ızgara

  const WEEKDAYS = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];

  /** Pazartesi başlangıçlı hafta indeksi (0 = Pazartesi). */
  const weekIndex = (date) => (date.getDay() + 6) % 7;

  define({
    type: 'calendar-month',
    surface: 'card',
    name: 'Aylık Takvim',
    icon: '🗓️',
    category: 'Saat ve Tarih',
    description: 'Ay görünümü; bugün vurgulu.',
    // Altı haftalık ızgara orta boy karta sığmıyor, satırlar kırpılıyordu.
    sizes: ['large', 'xlarge'],

    mount(ctx) {
      ctx.root.classList.add('calmonth');

      const title = el('div', { class: 'calmonth-title' });
      const prev = el('button', { class: 'calmonth-nav', text: '‹', 'data-interactive': '' });
      const next = el('button', { class: 'calmonth-nav', text: '›', 'data-interactive': '' });
      const grid = el('div', { class: 'calmonth-grid' });

      ctx.root.append(
        el('div', { class: 'calmonth-header' }, [prev, title, next]),
        el('div', { class: 'calmonth-week' }, WEEKDAYS.map((d) =>
          el('span', { text: d }))),
        grid
      );

      let offset = 0;   // görüntülenen ay, bugüne göre kaydırma

      function draw() {
        const today = new Date();
        const view = new Date(today.getFullYear(), today.getMonth() + offset, 1);
        title.textContent = fmt.date(view, { month: 'long', year: 'numeric' });

        grid.innerHTML = '';

        const first = new Date(view.getFullYear(), view.getMonth(), 1);
        const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
        const lead = weekIndex(first);
        const prevMonthDays = new Date(view.getFullYear(), view.getMonth(), 0).getDate();

        // Önceki aydan taşan günler
        for (let i = lead - 1; i >= 0; i--)
          grid.appendChild(el('span', { class: 'calmonth-day muted', text: prevMonthDays - i }));

        for (let d = 1; d <= daysInMonth; d++) {
          const isToday = offset === 0 && d === today.getDate();
          const date = new Date(view.getFullYear(), view.getMonth(), d);
          const weekend = weekIndex(date) >= 5;
          grid.appendChild(el('span', {
            class: `calmonth-day${isToday ? ' today' : ''}${weekend ? ' weekend' : ''}`,
            text: d,
          }));
        }

        // Yalnızca gereken hafta sayısı kadar satır: bazı aylar 5 haftaya
        // sığar, 42 hücreye zorlamak boş bir satır ekliyordu.
        const filled = lead + daysInMonth;
        const cells = Math.ceil(filled / 7) * 7;
        for (let i = 1; filled + i <= cells; i++)
          grid.appendChild(el('span', { class: 'calmonth-day muted', text: i }));
      }

      prev.addEventListener('click', () => { offset--; draw(); });
      next.addEventListener('click', () => { offset++; draw(); });
      title.addEventListener('click', () => { offset = 0; draw(); });

      draw();
      // Gece yarısını kaçırmamak için saatte bir tazele.
      return scheduler.every(3600, draw, { immediate: false });
    },
  });
})();
