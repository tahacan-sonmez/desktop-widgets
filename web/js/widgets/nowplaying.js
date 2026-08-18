/* Şu An Çalıyor — MPRIS üzerinden albüm kapağı, ilerleme ve kontroller. */
(function () {
  'use strict';
  const { define, call, on, el, svg, fmt, scheduler } = window.Widgets;

  define({
    type: 'now-playing',
    name: 'Şu An Çalıyor',
    icon: '🎵',
    category: 'Medya',
    description: 'Spotify, tarayıcı, VLC — MPRIS konuşan her oynatıcı.',
    sizes: ['medium', 'large'],
    accent: '#ff375f',

    mount(ctx) {
      ctx.root.classList.add('np');

      const art = el('div', { class: 'np-art' });
      const title = el('div', { class: 'np-title', text: 'Çalan bir şey yok' });
      const artist = el('div', { class: 'np-artist' });
      const source = el('div', { class: 'np-source' });

      const elapsed = el('span', { class: 'np-time', text: '0:00' });
      const total = el('span', { class: 'np-time', text: '0:00' });
      const barFill = el('div', { class: 'np-bar-fill' });
      const bar = el('div', { class: 'np-bar', 'data-interactive': '' }, [barFill]);

      const button = (label, action, cls) => el('button', {
        class: `np-btn ${cls || ''}`,
        'data-interactive': '',
        text: label,
        onclick: () => {
          call('mpris.control', { action }).then(refresh).catch(() => {});
        },
      });

      const playPause = button('▶', 'PlayPause', 'np-play');

      // Karıştır ve tekrarla, MPRIS'in Shuffle / LoopStatus özelliklerini yazar.
      //
      // İkonlar emoji değil SVG: 🔀 ve 🔁 arayüz yazı tipinde bulunmadığı için
      // yedek gliflere düşüyor ve bozuk görünüyordu.
      const strokeIcon = (paths) => svg(`
        <svg class="np-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>
      `);

      const shuffleIcon = () => strokeIcon(
        '<path d="M16 3h5v5"/><path d="M4 20 21 3"/>' +
        '<path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="m4 4 5 5"/>');

      const repeatIcon = (single) => strokeIcon(
        '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/>' +
        '<path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>' +
        (single ? '<path d="M11 10.5 12.5 9.5V15" stroke-width="2.2"/>' : ''));

      const shuffle = el('button', {
        class: 'np-btn np-toggle', 'data-interactive': '', title: 'Karıştır',
        onclick: () => {
          if (!track) return;
          call('mpris.setShuffle', { shuffle: !track.shuffle }).then(refresh).catch(() => {});
        },
      });
      const repeat = el('button', {
        class: 'np-btn np-toggle', 'data-interactive': '', title: 'Tekrarla',
        onclick: () => {
          if (!track) return;
          const order = ['None', 'Playlist', 'Track'];
          const next = order[(order.indexOf(track.loop ?? 'None') + 1) % order.length];
          call('mpris.setLoop', { loop: next }).then(refresh).catch(() => {});
        },
      });

      shuffle.appendChild(shuffleIcon());
      repeat.appendChild(repeatIcon(false));

      const controls = el('div', { class: 'np-controls' }, [
        shuffle,
        button('⏮', 'Previous'),
        playPause,
        button('⏭', 'Next'),
        repeat,
      ]);

      ctx.root.append(
        el('div', { class: 'np-main' }, [
          art,
          el('div', { class: 'np-meta' }, [source, title, artist]),
        ]),
        el('div', { class: 'np-progress' }, [elapsed, bar, total]),
        controls
      );

      // Konum yalnızca saniyede bir yerel olarak ilerletilir; her karede
      // D-Bus'a gitmek gereksiz pahalı olurdu.
      let track = null;
      let sampledAt = 0;

      // ------------------------------------------------------------ Kapak
      //
      // Kapak alanı hiçbir zaman boş kalmaz. Sıra: MPRIS albüm kapağı →
      // oynatıcının uygulama simgesi → parçanın adından türetilen renkli
      // kapak. Simge sorgusu D-Bus'a gittiği için oynatıcı başına önbelleklenir.

      const iconCache = new Map();
      let artKey = null;          // aynı parçada kapak tekrar çözülmesin

      function appIcon(player) {
        const key = player.desktopEntry || player.identity;
        if (!key) return Promise.resolve(null);
        if (iconCache.has(key)) return Promise.resolve(iconCache.get(key));

        return call('desktop.appIcon', { id: player.desktopEntry, name: player.identity })
          .then((uri) => { iconCache.set(key, uri); return uri; })
          .catch(() => { iconCache.set(key, null); return null; });
      }

      /** Verilen adreslerden ilk gerçekten yüklenebileni döndürür. */
      function loadFirst(urls) {
        const next = (index) => {
          if (index >= urls.length) return Promise.resolve(null);
          return new Promise((resolve) => {
            const probe = new Image();
            probe.onload = () => resolve(urls[index]);
            probe.onerror = () => resolve(null);
            probe.src = urls[index];
          }).then((hit) => hit || next(index + 1));
        };
        return next(0);
      }

      const BROWSERS = /chrom|firefox|brave|edge|vivaldi|opera|zen|librewolf/i;

      /** Metinden kararlı bir renk çifti üretir — aynı parça hep aynı kapak. */
      function tintFor(text) {
        let hash = 0;
        for (let i = 0; i < text.length; i++)
          hash = (hash * 31 + text.charCodeAt(i)) % 360;
        return `linear-gradient(145deg, hsl(${hash} 62% 52%), hsl(${(hash + 42) % 360} 58% 34%))`;
      }

      const setArt = (url, isIcon) => {
        art.style.backgroundImage = `url("${url.replace(/"/g, '%22')}")`;
        art.classList.toggle('np-art-icon', Boolean(isIcon));
        art.textContent = '';
      };

      /**
       * Kapağı sırayla dener: MPRIS kapağı → (tarayıcıysa) YouTube küçük
       * resmi → oynatıcının uygulama simgesi → parçadan türetilen renk.
       * Hiçbir aşamada boş bırakılmaz.
       */
      async function paintArt(player) {
        const key = `${player.identity}|${player.title}|${player.artist}|${player.artUrl}`;
        if (key === artKey) return;
        artKey = key;

        const label = [player.title, player.artist].filter(Boolean).join(' ') || player.identity;

        // 1) http(s) kapağı doğrudan; file:// olanı GJS okuyup data: URI verir
        //    (Chrome geçici dosyayı sildiği için çoğu zaman null döner).
        if (player.artUrl) {
          if (/^https?:/.test(player.artUrl)) {
            const hit = await loadFirst([player.artUrl]);
            if (hit) return setArt(hit, false);
          } else {
            const inlined = await call('artwork.inline', { uri: player.artUrl }).catch(() => null);
            if (inlined) return setArt(inlined, false);
          }
        }

        // 2) Tarayıcıda çalıyorsa başlıktan YouTube kapağını bul.
        if (BROWSERS.test(player.identity) && player.title) {
          const found = await call('artwork.youtube', {
            title: player.title,
            artist: player.artist,
          }).catch(() => null);

          if (found && found.urls) {
            const hit = await loadFirst(found.urls);
            if (hit) return setArt(hit, false);
          }
        }

        // 3) Uygulama simgesi
        const icon = await appIcon(player);
        if (icon) return setArt(icon, true);

        // 4) Son çare: parçaya özgü renk
        art.style.backgroundImage = tintFor(label);
        art.classList.remove('np-art-icon');
        art.textContent = '♪';
      }

      function paint() {
        if (!track) {
          barFill.style.width = '0%';
          elapsed.textContent = '0:00';
          total.textContent = '0:00';
          return;
        }
        const drift = track.status === 'Playing' ? (Date.now() - sampledAt) / 1000 : 0;
        const position = Math.min(track.length || Infinity, track.position + drift);
        elapsed.textContent = fmt.clock(position);
        total.textContent = track.length ? fmt.clock(track.length) : '—';
        barFill.style.width = track.length
          ? `${Math.min(100, (position / track.length) * 100)}%`
          : '0%';
      }

      function refresh() {
        return call('mpris.status').then((data) => {
          const active = data.active;

          if (!active || active.status === 'Stopped') {
            track = null;
            ctx.root.classList.add('np-idle');
            title.textContent = 'Çalan bir şey yok';
            artist.textContent = '';
            source.textContent = '';
            // Boştayken de kapak alanı boş bırakılmıyor.
            artKey = null;
            art.style.backgroundImage = tintFor('sessizlik');
            art.classList.remove('np-art-icon');
            art.textContent = '♪';
            playPause.textContent = '▶';
            paint();
            return;
          }

          ctx.root.classList.remove('np-idle');
          track = active;
          sampledAt = active.sampledAt;

          title.textContent = active.title || 'Bilinmeyen parça';
          artist.textContent = [active.artist, active.album].filter(Boolean).join(' — ');
          source.textContent = active.identity;
          playPause.textContent = active.status === 'Playing' ? '⏸' : '▶';

          // Oynatıcı desteklemiyorsa (Shuffle/LoopStatus null) düğmeler sönük.
          shuffle.classList.toggle('active', active.shuffle === true);
          shuffle.disabled = active.shuffle === null;
          repeat.classList.toggle('active', Boolean(active.loop) && active.loop !== 'None');
          repeat.disabled = active.loop === null;
          repeat.replaceChildren(repeatIcon(active.loop === 'Track'));

          paintArt(active);
          paint();
        }).catch(() => {});
      }

      bar.addEventListener('click', (event) => {
        if (!track || !track.length) return;
        const rect = bar.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        call('mpris.seek', { position: ratio * track.length }).then(refresh).catch(() => {});
      });

      const offEvent = on('mpris.changed', refresh);
      const stopPoll = scheduler.every(5, refresh);
      const stopPaint = scheduler.every(0.5, paint, { immediate: false });

      return () => { offEvent(); stopPoll(); stopPaint(); };
    },
  });
})();
