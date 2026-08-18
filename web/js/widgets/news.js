/* Haberler — RSS/Atom beslemelerinden başlıklar; tıklayınca tarayıcıda açılır. */
(function () {
  'use strict';
  const { define, call, el, fmt, scheduler } = window.Widgets;

  define({
    type: 'news',
    name: 'Haberler',
    icon: '📰',
    category: 'Bilgi',
    description: 'Seçtiğiniz RSS beslemelerinden son başlıklar.',
    sizes: ['medium', 'wide', 'large', 'xlarge'],
    accent: '#ff453a',

    settings(ctx) {
      const value = (ctx.config.feeds || [
        'https://feeds.bbci.co.uk/turkce/rss.xml',
        'https://news.google.com/rss?hl=tr&gl=TR&ceid=TR:tr',
      ]).join('\n');

      const area = el('textarea', { rows: '6', value });
      area.addEventListener('change', () => {
        ctx.save({ feeds: area.value.split('\n').map((s) => s.trim()).filter(Boolean) });
        ctx.close();
      });

      ctx.root.appendChild(el('div', { class: 'setting-row' }, [
        el('label', { text: 'Besleme adresleri (her satıra bir tane)' }), area,
        el('span', { class: 'setting-hint', text: 'RSS 2.0 ve Atom desteklenir.' }),
      ]));
    },

    mount(ctx) {
      ctx.root.classList.add('news');

      const list = el('div', { class: 'news-list' });
      const stamp = el('span', { class: 'news-stamp' });
      ctx.root.append(
        el('div', { class: 'news-head' }, [
          el('span', { class: 'widget-title', text: 'Haberler' }),
          stamp,
        ]),
        list
      );

      // Başlıklar iki satıra sarabildiği için kart yüksekliğine göre ölçülü
      // sayıda gösteriliyor; fazlası alttan kırpılıyordu. Tek satır yüksekliğe
      // sıkışan boyutlarda başlık da tek satıra kırpılır.
      const limit = { medium: 3, wide: 3, large: 6, xlarge: 9 }[ctx.size] || 3;
      if (ctx.size === 'medium' || ctx.size === 'wide')
        ctx.root.classList.add('news--tight');

      return scheduler.every(600, () => {
        call('feeds.news', { feeds: ctx.config.feeds }).then((data) => {
          list.innerHTML = '';
          stamp.textContent = fmt.time(new Date());

          if (!data.items.length) {
            list.appendChild(el('div', { class: 'widget-error' }, [
              el('div', { text: 'Başlık alınamadı' }),
              el('small', { text: data.errors[0] || 'Besleme boş' }),
            ]));
            return;
          }

          for (const item of data.items.slice(0, limit)) {
            list.appendChild(el('button', {
              class: 'news-item',
              'data-interactive': '',
              title: item.summary || item.title,
              onclick: () => {
                if (item.link) call('desktop.openUri', { uri: item.link }).catch(() => {});
              },
            }, [
              el('span', { class: 'news-title', text: item.title }),
              el('span', { class: 'news-meta' }, [
                el('span', { text: item.source || '' }),
                el('span', { text: item.published ? fmt.relative(item.published) : '' }),
              ]),
            ]));
          }
        }).catch((error) => {
          list.innerHTML = '';
          list.appendChild(el('div', { class: 'widget-error', text: error.message }));
        });
      });
    },
  });
})();
