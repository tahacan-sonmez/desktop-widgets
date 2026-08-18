/* Fotoğraflar — Resimler klasöründen çapraz geçişli slayt gösterisi. */
(function () {
  'use strict';
  const { define, call, el, fmt, scheduler } = window.Widgets;

  define({
    type: 'photos',
    name: 'Fotoğraflar',
    icon: '🖼️',
    category: 'Medya',
    description: 'Resimler klasörünüzden anılar.',
    sizes: ['medium', 'large', 'xlarge'],

    settings(ctx) {
      const seconds = ctx.config.interval || 12;
      ctx.root.appendChild(el('div', { class: 'setting-row' }, [
        el('label', { text: 'Geçiş süresi' }),
        el('div', { class: 'chip-row' }, [5, 12, 30, 60].map((value) =>
          el('button', {
            class: `chip${seconds === value ? ' active' : ''}`,
            text: `${value} sn`,
            onclick: () => { ctx.save({ interval: value }); ctx.close(); },
          }))),
      ]));

      const input = el('input', {
        type: 'text',
        placeholder: '~/Resimler',
        value: ctx.config.path || '',
      });
      input.addEventListener('change', () => {
        ctx.save({ path: input.value.trim() || undefined });
        ctx.close();
      });
      ctx.root.appendChild(el('div', { class: 'setting-row' }, [
        el('label', { text: 'Klasör' }), input,
        el('span', { class: 'setting-hint', text: 'Boş bırakılırsa XDG Resimler klasörü kullanılır.' }),
      ]));

      const withShots = Boolean(ctx.config.includeScreenshots);
      ctx.root.appendChild(el('div', { class: 'setting-row' }, [
        el('label', { text: 'Ekran görüntüleri' }),
        el('div', { class: 'size-choices' }, [
          el('button', {
            class: `size-choice${withShots ? '' : ' active'}`,
            text: 'Gizle',
            onclick: () => { ctx.save({ includeScreenshots: false }); ctx.close(); },
          }),
          el('button', {
            class: `size-choice${withShots ? ' active' : ''}`,
            text: 'Göster',
            onclick: () => { ctx.save({ includeScreenshots: true }); ctx.close(); },
          }),
        ]),
      ]));
    },

    mount(ctx) {
      ctx.root.classList.add('photos');

      // İki katman arasında çapraz geçiş yapılıyor.
      const layers = [el('div', { class: 'photo-layer' }), el('div', { class: 'photo-layer' })];
      const caption = el('div', { class: 'photo-caption' });
      ctx.root.append(layers[0], layers[1], caption);

      let photos = [];
      let index = 0;
      let front = 0;

      function show() {
        if (!photos.length) return;
        const photo = photos[index % photos.length];
        const back = 1 - front;

        layers[back].style.backgroundImage = `url("${photo.uri.replace(/"/g, '%22')}")`;
        layers[back].classList.add('visible');
        layers[front].classList.remove('visible');
        front = back;

        caption.textContent = `${photo.name} · ${fmt.relative(photo.modified)}`;
        index++;
      }

      ctx.root.addEventListener('click', (event) => {
        if (event.target.closest('.widget-remove')) return;
        show();
      });

      call('photos.list', {
        path: ctx.config.path,
        includeScreenshots: Boolean(ctx.config.includeScreenshots),
      })
        .then((data) => {
          photos = data.photos || [];
          if (!photos.length) {
            caption.textContent = `${data.root || 'Resimler'} klasöründe fotoğraf yok`;
            return;
          }
          // Rastgele bir yerden başla ki her açılışta aynı kare olmasın.
          index = Math.floor(Math.random() * photos.length);
          show();
        })
        .catch((error) => { caption.textContent = error.message; });

      return scheduler.every(ctx.config.interval || 12, () => {
        if (photos.length > 1) show();
      }, { immediate: false });
    },
  });
})();
