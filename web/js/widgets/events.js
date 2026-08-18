/*
 * Etkinlikler — "sıradaki etkinlik" kartı ve gün listesi.
 *
 * Makinede bir takvim kaynağı (Evolution Data Server) bulunmadığı için
 * etkinlikler widget üzerinden girilir ve yerel JSON'da saklanır.
 * Giriş biçimi: "14:30 Tasarım toplantısı" ya da "yarın 09:00 Sprint".
 */
(function () {
  'use strict';
  const { define, call, el, fmt, scheduler } = window.Widgets;

  const FILE = 'events.json';
  const COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#bf5af0', '#ff375f', '#40c8e0'];

  /** "yarın 09:00 Sprint" gibi bir satırı çözümler. */
  function parseEntry(text) {
    let rest = text.trim();
    let dayOffset = 0;

    const prefix = rest.match(/^(bugün|yarın|dün)\s+/i);
    if (prefix) {
      const word = prefix[1].toLocaleLowerCase('tr-TR');
      dayOffset = word === 'yarın' ? 1 : word === 'dün' ? -1 : 0;
      rest = rest.slice(prefix[0].length);
    }

    const time = rest.match(/^(\d{1,2})[:.](\d{2})\s*/);
    if (!time)
      return null;

    const when = new Date();
    when.setDate(when.getDate() + dayOffset);
    when.setHours(Number(time[1]), Number(time[2]), 0, 0);

    const title = rest.slice(time[0].length).trim();
    if (!title)
      return null;

    return { id: `e${Date.now()}`, at: when.getTime(), title };
  }

  define({
    type: 'events',
    surface: 'card',
    name: 'Etkinlikler',
    icon: '📌',
    category: 'Üretkenlik',
    description: 'Sıradaki etkinlik ve günün programı.',
    sizes: ['medium', 'large'],

    mount(ctx) {
      ctx.root.classList.add('events');

      const lead = el('div', { class: 'ev-lead' });
      const list = el('div', { class: 'ev-list' });
      const input = el('input', {
        class: 'ev-input',
        type: 'text',
        placeholder: '14:30 Tasarım toplantısı',
        'data-interactive': '',
        title: 'Saat + başlık. Başına "yarın" yazabilirsiniz.',
      });

      ctx.root.append(lead, list, input);

      let events = [];

      const persist = () => call('store.write', { file: FILE, data: { events } })
        .catch((e) => console.warn('Etkinlik kaydedilemedi:', e.message));

      function draw() {
        const now = Date.now();
        // Geçmiş etkinlikler bir gün sonra kendiliğinden düşer.
        events = events.filter((event) => event.at > now - 86400000);
        events.sort((a, b) => a.at - b.at);

        const upcoming = events.filter((event) => event.at >= now);
        const next = upcoming[0];

        lead.innerHTML = '';
        if (next) {
          const minutes = Math.round((next.at - now) / 60000);
          lead.append(
            el('div', { class: 'ev-lead-label', text: 'Sıradaki etkinlik' }),
            el('div', { class: 'ev-lead-title', text: next.title }),
            el('div', { class: 'ev-lead-time' }, [
              el('strong', { text: fmt.time(new Date(next.at)) }),
              el('span', {
                text: minutes < 60
                  ? ` · ${minutes} dk sonra`
                  : ` · ${fmt.relative(next.at)}`,
              }),
            ])
          );
        } else {
          lead.append(
            el('div', { class: 'ev-lead-label', text: 'Sıradaki etkinlik' }),
            el('div', { class: 'ev-empty', text: 'Planlanmış bir şey yok' })
          );
        }

        list.innerHTML = '';
        const limit = ctx.size === 'large' ? 5 : 2;
        for (const [index, event] of upcoming.slice(1, 1 + limit).entries()) {
          list.appendChild(el('div', {
            class: 'ev-item',
            style: { '--ev-color': COLORS[index % COLORS.length] },
          }, [
            el('div', { class: 'ev-item-main' }, [
              el('span', { class: 'ev-item-title', text: event.title }),
              el('span', { class: 'ev-item-time', text: fmt.time(new Date(event.at)) }),
            ]),
            el('button', {
              class: 'ev-remove',
              'data-interactive': '',
              title: 'Sil',
              text: '✕',
              onclick: () => {
                events = events.filter((other) => other.id !== event.id);
                persist();
                draw();
              },
            }),
          ]));
        }
      }

      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        const parsed = parseEntry(input.value);
        if (!parsed) {
          input.placeholder = 'Biçim: 14:30 Başlık';
          input.value = '';
          setTimeout(() => { input.placeholder = '14:30 Tasarım toplantısı'; }, 2500);
          return;
        }
        events.push(parsed);
        input.value = '';
        persist();
        draw();
      });

      call('store.read', { file: FILE })
        .then((data) => {
          events = Array.isArray(data && data.events) ? data.events : [];
          draw();
        })
        .catch(() => draw());

      // "8 dk sonra" gibi ifadeler taze kalsın.
      return scheduler.every(30, draw, { immediate: false });
    },
  });
})();
