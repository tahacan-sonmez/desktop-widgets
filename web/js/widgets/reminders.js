/* Anımsatıcılar — yerel JSON dosyasında saklanan etkileşimli görev listesi. */
(function () {
  'use strict';
  const { define, call, el, fmt } = window.Widgets;

  const FILE = 'reminders.json';

  define({
    type: 'reminders',
    surface: 'card',
    name: 'Anımsatıcılar',
    icon: '☑️',
    category: 'Üretkenlik',
    description: 'Tıklanabilir görev listesi; ~/.config içinde saklanır.',
    sizes: ['medium', 'large'],
    accent: '#ff9f0a',

    mount(ctx) {
      ctx.root.classList.add('reminders');

      const listNode = el('div', { class: 'rem-list' });
      const input = el('input', {
        class: 'rem-input',
        type: 'text',
        placeholder: 'Yeni anımsatıcı…',
        'data-interactive': '',
      });
      const counter = el('span', { class: 'rem-count' });

      ctx.root.append(
        el('div', { class: 'rem-head' }, [
          el('span', { class: 'widget-title', text: 'Anımsatıcılar' }),
          counter,
        ]),
        listNode,
        input
      );

      let items = [];

      const persist = () => call('store.write', { file: FILE, data: { items } })
        .catch((e) => console.warn('Anımsatıcı kaydedilemedi:', e.message));

      function draw() {
        listNode.innerHTML = '';
        const open = items.filter((i) => !i.done);
        const done = items.filter((i) => i.done);
        counter.textContent = open.length ? `${open.length} açık` : 'tamamlandı';

        if (!items.length) {
          listNode.appendChild(el('div', { class: 'rem-empty', text: 'Her şey tamam 🎉' }));
          return;
        }

        // Tamamlananlar altta, en son eklenen üstte.
        for (const item of open.concat(done.slice(0, 5))) {
          listNode.appendChild(el('div', { class: `rem-item${item.done ? ' done' : ''}` }, [
            el('button', {
              class: 'rem-check',
              'data-interactive': '',
              title: item.done ? 'Geri al' : 'Tamamlandı olarak işaretle',
              text: item.done ? '✓' : '',
              onclick: () => {
                item.done = !item.done;
                item.doneAt = item.done ? Date.now() : null;
                persist();
                draw();
              },
            }),
            el('span', { class: 'rem-text', text: item.text }),
            el('button', {
              class: 'rem-delete',
              'data-interactive': '',
              title: 'Sil',
              text: '✕',
              onclick: () => {
                items = items.filter((other) => other !== item);
                persist();
                draw();
              },
            }),
          ]));
        }
      }

      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        const text = input.value.trim();
        if (!text) return;
        items.unshift({ text, done: false, createdAt: Date.now() });
        input.value = '';
        persist();
        draw();
      });

      call('store.read', { file: FILE })
        .then((data) => {
          items = Array.isArray(data && data.items) ? data.items : [];
          draw();
        })
        .catch(() => draw());

      return () => {};
    },
  });
})();
