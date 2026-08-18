/* Notlar — düzenlenebilir yapışkan not ve çok notlu defter. */
(function () {
  'use strict';
  const { define, call, el, fmt } = window.Widgets;

  // ------------------------------------------------------- Yapışkan not

  // Kart zemininin üstüne binen yumuşak renk katmanları. Tamamen renkli bir
  // zemin yerine ince bir ton: koyu ve açık temada aynı şekilde çalışır.
  const TINTS = {
    none: 'Nötr',
    blue: 'Mavi',
    green: 'Yeşil',
    orange: 'Turuncu',
    purple: 'Mor',
    pink: 'Pembe',
  };

  define({
    type: 'sticky',
    surface: 'card',
    name: 'Not',
    icon: '🗒️',
    category: 'Üretkenlik',
    description: 'Serbest metin; yazdıkça diske kaydedilir.',
    sizes: ['small', 'medium', 'large'],

    settings(ctx) {
      ctx.root.append(
        el('div', { class: 'setting-row' }, [
          el('label', { text: 'Not kutusu' }),
          el('div', { class: 'chip-row' }, ['a', 'b', 'c', 'd'].map((slot) =>
            el('button', {
              class: `chip${(ctx.config.slot || 'a') === slot ? ' active' : ''}`,
              text: slot.toUpperCase(),
              onclick: () => { ctx.save({ slot }); ctx.close(); },
            }))),
          el('span', {
            class: 'setting-hint',
            text: 'Aynı kutuyu seçen iki widget aynı metni gösterir; farklı kutular bağımsızdır.',
          }),
        ]),
        el('div', { class: 'setting-row' }, [
          el('label', { text: 'Renk' }),
          el('div', { class: 'chip-row' }, Object.entries(TINTS).map(([key, label]) =>
            el('button', {
              class: `chip chip--tint tint-${key}${(ctx.config.tint || 'none') === key ? ' active' : ''}`,
              text: label,
              onclick: () => { ctx.save({ tint: key }); ctx.close(); },
            }))),
        ])
      );
    },

    mount(ctx) {
      ctx.root.classList.add('sticky');

      const tint = ctx.config.tint || 'none';
      if (tint !== 'none')
        ctx.node.classList.add(`sticky-tint--${tint}`);

      const file = `sticky-${ctx.config.slot || 'a'}.json`;

      const stamp = el('span', { class: 'sticky-stamp' });
      const area = el('textarea', {
        class: 'sticky-area',
        placeholder: 'Not yazın…',
        'data-interactive': '',
        spellcheck: 'false',
      });

      ctx.root.append(
        el('div', { class: 'sticky-head' }, [
          el('span', { class: 'sticky-dot' }),
          el('span', { class: 'widget-title', text: 'Not' }),
          stamp,
        ]),
        area
      );

      // Her tuşta diske yazmamak için kısa bir gecikme.
      let timer = null;
      area.addEventListener('input', () => {
        clearTimeout(timer);
        stamp.textContent = 'yazılıyor…';
        timer = setTimeout(() => {
          call('store.write', { file, data: { text: area.value, savedAt: Date.now() } })
            .then(() => { stamp.textContent = `kaydedildi ${fmt.time(new Date())}`; })
            .catch((e) => { stamp.textContent = e.message; });
        }, 600);
      });

      call('store.read', { file }).then((data) => {
        if (data && typeof data.text === 'string') {
          area.value = data.text;
          if (data.savedAt) stamp.textContent = `kaydedildi ${fmt.time(new Date(data.savedAt))}`;
        }
      }).catch(() => {});

      return () => clearTimeout(timer);
    },
  });

  // ------------------------------------------------------------ Defter

  const FILE = 'notes.json';

  define({
    type: 'notes',
    surface: 'card',
    name: 'Notlar',
    icon: '📝',
    category: 'Üretkenlik',
    description: 'Birden çok not; solda liste, sağda düzenleyici.',
    sizes: ['large', 'xlarge'],

    mount(ctx) {
      ctx.root.classList.add('notes');

      const listNode = el('div', { class: 'notes-list' });
      const editor = el('textarea', {
        class: 'notes-editor',
        placeholder: 'Bir not seçin veya yeni oluşturun…',
        'data-interactive': '',
        spellcheck: 'false',
      });
      const addButton = el('button', {
        class: 'notes-add',
        'data-interactive': '',
        text: '+ Yeni not',
        onclick: () => {
          notes.unshift({ id: `n${Date.now()}`, text: '', updatedAt: Date.now() });
          activeId = notes[0].id;
          persist();
          draw();
          editor.focus();
        },
      });

      // Sarı başlık şeridi — referans tasarımdaki Notlar widget'ının imzası.
      const banner = el('div', { class: 'notes-banner' }, [
        el('span', { class: 'notes-banner-icon', text: '🗂' }),
        el('span', { class: 'notes-banner-title', text: 'Notlar' }),
        el('span', { class: 'notes-banner-count' }),
      ]);

      ctx.root.append(
        banner,
        el('div', { class: 'notes-columns' }, [
          el('div', { class: 'notes-side' }, [listNode, addButton]),
          editor,
        ])
      );

      let notes = [];
      let activeId = null;

      const persist = () => call('store.write', { file: FILE, data: { notes } })
        .catch((e) => console.warn('Notlar kaydedilemedi:', e.message));

      const titleOf = (note) => (note.text.split('\n')[0] || 'Yeni not').slice(0, 28);

      function draw() {
        banner.querySelector('.notes-banner-count').textContent =
          notes.length ? `${notes.length} not` : '';

        listNode.innerHTML = '';
        for (const note of notes) {
          listNode.appendChild(el('button', {
            class: `notes-item${note.id === activeId ? ' active' : ''}`,
            'data-interactive': '',
            onclick: () => { activeId = note.id; draw(); },
          }, [
            el('span', { class: 'notes-item-title', text: titleOf(note) }),
            el('span', { class: 'notes-item-date', text: fmt.relative(note.updatedAt) }),
          ]));
        }
        const active = notes.find((n) => n.id === activeId);
        editor.value = active ? active.text : '';
        editor.disabled = !active;
      }

      let timer = null;
      editor.addEventListener('input', () => {
        const active = notes.find((n) => n.id === activeId);
        if (!active) return;
        active.text = editor.value;
        active.updatedAt = Date.now();
        clearTimeout(timer);
        timer = setTimeout(() => { persist(); draw(); }, 700);
      });

      call('store.read', { file: FILE }).then((data) => {
        notes = Array.isArray(data && data.notes) ? data.notes : [];
        activeId = notes.length ? notes[0].id : null;
        draw();
      }).catch(() => draw());

      return () => clearTimeout(timer);
    },
  });
})();
