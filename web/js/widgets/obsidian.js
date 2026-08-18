/* Obsidian — kasadaki son notlar ve günlük nota hızlı yakalama. */
(function () {
  'use strict';
  const { define, call, el, fmt, scheduler } = window.Widgets;

  define({
    type: 'obsidian',
    surface: 'card',
    name: 'Obsidian',
    icon: '🪨',
    category: 'Üretkenlik',
    description: 'Son notlar; tıklayınca Obsidian\'da açılır. Alt satır günlük nota yazar.',
    sizes: ['medium', 'large', 'xlarge'],
    accent: '#7c3aed',

    settings(ctx) {
      const input = el('input', {
        type: 'text',
        placeholder: 'Boş bırakılırsa Obsidian\'ın açık kasası kullanılır',
        value: ctx.config.vault || '',
      });
      input.addEventListener('change', () => {
        ctx.save({ vault: input.value.trim() || undefined });
        ctx.close();
      });

      const known = el('div', { class: 'chip-row' });
      call('obsidian.vaults').then((list) => {
        if (!list.length) {
          known.appendChild(el('span', {
            class: 'setting-hint',
            text: 'Kayıtlı kasa bulunamadı. Obsidian\'ı bir kez açıp kasayı seçin.',
          }));
          return;
        }
        for (const vault of list) {
          known.appendChild(el('button', {
            class: `chip${ctx.config.vault === vault.path ? ' active' : ''}`,
            text: vault.name,
            title: vault.path,
            onclick: () => { ctx.save({ vault: vault.path }); ctx.close(); },
          }));
        }
      }).catch(() => {});

      ctx.root.append(
        el('div', { class: 'setting-row' }, [
          el('label', { text: 'Kasa' }), known, input,
        ])
      );
    },

    mount(ctx) {
      ctx.root.classList.add('obsidian');

      const title = el('span', { class: 'widget-title', text: 'Obsidian' });
      const count = el('span', { class: 'obs-count' });
      const list = el('div', { class: 'obs-list' });
      const capture = el('input', {
        class: 'obs-capture',
        type: 'text',
        placeholder: 'Günlük nota ekle…',
        'data-interactive': '',
      });

      ctx.root.append(
        el('div', { class: 'obs-head' }, [title, count]),
        list,
        capture
      );

      const limit = { medium: 3, large: 7, xlarge: 7 }[ctx.size] || 4;
      const vault = ctx.config.vault;

      function refresh() {
        return call('obsidian.recent', { vault, limit }).then((data) => {
          title.textContent = data.vault.name;
          count.textContent = `${data.total} not`;
          list.innerHTML = '';

          if (!data.notes.length) {
            list.appendChild(el('div', { class: 'obs-empty', text: 'Kasada not yok' }));
            return;
          }

          for (const note of data.notes) {
            list.appendChild(el('button', {
              class: 'obs-item',
              'data-interactive': '',
              title: note.relative,
              onclick: () => {
                call('obsidian.open', { vault, path: note.path }).catch((e) =>
                  console.warn('Obsidian açılamadı:', e.message));
              },
            }, [
              el('span', { class: 'obs-item-title', text: note.title }),
              note.excerpt && el('span', { class: 'obs-item-excerpt', text: note.excerpt }),
              el('span', { class: 'obs-item-date', text: fmt.relative(note.modified) }),
            ].filter(Boolean)));
          }
        }).catch((error) => {
          list.innerHTML = '';
          list.appendChild(el('div', { class: 'widget-error' }, [
            el('div', { text: 'Kasa okunamadı' }),
            el('small', { text: error.message }),
          ]));
        });
      }

      capture.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        const text = capture.value.trim();
        if (!text) return;

        capture.disabled = true;
        call('obsidian.append', { vault, text })
          .then(() => {
            capture.value = '';
            capture.placeholder = 'Günlük nota eklendi ✓';
            // Dosya değişti; liste yeni sıralamayı göstersin.
            return refresh();
          })
          .catch((error) => { capture.placeholder = error.message; })
          .finally(() => {
            capture.disabled = false;
            setTimeout(() => { capture.placeholder = 'Günlük nota ekle…'; }, 2500);
          });
      });

      return scheduler.every(60, refresh);
    },
  });
})();
