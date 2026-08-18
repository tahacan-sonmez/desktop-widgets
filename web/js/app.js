/*
 * Pano yöneticisi: yerleşim kalıcılığı, sürükleme, düzenleme modu,
 * widget galerisi ve bağlam menüsü.
 */
(function () {
  'use strict';

  const { call, el, fmt } = window.Widgets;

  const LAYOUT_FILE = 'layout.json';

  /*
   * Ölçek.
   *
   * CSS, 1080p'de 150px'lik hücreye göre yazıldı; bu referans ölçü. Gerçek
   * hücre ekran yüksekliğinden türetilir ve aynı çarpan --ui-scale olarak
   * widget gövdesine uygulanır. Böylece tipografi, iç boşluklar ve göstergeler
   * ızgarayla birlikte ölçeklenir — yoksa 4K'da minik yazı, küçük ekranda
   * taşma olurdu.
   *
   * screen.height mantıksal CSS pikselidir: 4K ekran %200 ölçeklemede 1080
   * bildirir ve çarpan doğru şekilde 1 çıkar.
   */
  const REF_CELL = 150;
  const REF_GAP = 20;
  const REF_HEIGHT = 1080;
  const MIN_SCALE = 0.75;
  const MAX_SCALE = 2.25;

  let uiScale = 1;
  let CELL = REF_CELL;
  let GAP = REF_GAP;
  let STEP = CELL + GAP;

  /**
   * @param {number} multiplier - Kullanıcı tercihi (settings.json > scale).
   *   Otomatik ölçek üzerine binen ince ayar; 1 varsayılan.
   */
  function applyScale(multiplier = 1) {
    const height = window.screen && window.screen.height ? window.screen.height : REF_HEIGHT;
    const auto = (height / REF_HEIGHT) * (Number(multiplier) || 1);
    uiScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, auto));

    CELL = Math.round(REF_CELL * uiScale);
    GAP = Math.round(REF_GAP * uiScale);
    STEP = CELL + GAP;

    document.documentElement.style.setProperty('--ui-scale', uiScale);
  }

  // Panonun sol/üst kenar boşluğu. Widget'lar mutlak konumlandırıldığı için
  // .board üzerindeki CSS padding'i onlara işlemez; boşluk buradan verilir.
  // Kenar boşluğu da ölçekle birlikte büyür.
  const REF_PAD = 5;
  const pad = () => Math.round(REF_PAD * uiScale);

  // Üst panelin altında kalan şerit. _NET_WORKAREA gerçek piksel bildirdiği
  // için ölçeklenmez; olduğu gibi eklenir.
  let panelInset = 0;
  const topInset = () => pad() + panelInset;

  const SIZES = {
    small:  { w: 1, h: 1, label: 'Küçük' },
    medium: { w: 2, h: 1, label: 'Orta' },
    large:  { w: 2, h: 2, label: 'Büyük' },
    wide:   { w: 4, h: 1, label: 'Geniş' },
    xlarge: { w: 4, h: 2, label: 'Çok büyük' },
  };

  const DEFAULT_LAYOUT = [
    { type: 'clock',           size: 'small',  col: 0, row: 0 },
    { type: 'weather-now',     size: 'small',  col: 1, row: 0 },
    { type: 'calendar-day',    size: 'small',  col: 2, row: 0 },
    { type: 'battery',         size: 'small',  col: 3, row: 0 },
    { type: 'now-playing',     size: 'medium', col: 0, row: 1 },
    { type: 'weather-forecast',size: 'medium', col: 2, row: 1 },
    { type: 'system',          size: 'medium', col: 0, row: 2 },
    { type: 'reminders',       size: 'large',  col: 2, row: 2 },
    { type: 'obsidian',        size: 'large',  col: 6, row: 0 },
    { type: 'batteries',       size: 'medium', col: 6, row: 2 },
    { type: 'events',          size: 'large',  col: 8, row: 0 },
    { type: 'timer',           size: 'medium', col: 8, row: 2 },
    { type: 'calendar-month',  size: 'medium', col: 0, row: 3 },
    { type: 'stocks',          size: 'medium', col: 4, row: 0 },
    { type: 'photos',          size: 'large',  col: 4, row: 1 },
    { type: 'news',            size: 'wide',   col: 4, row: 3 },
  ];

  const backdrop = document.getElementById('backdrop');
  const board = document.getElementById('board');
  const hint = document.getElementById('hint');
  const menu = document.getElementById('menu');
  const gallery = document.getElementById('gallery');
  const galleryList = document.getElementById('gallery-list');
  const gallerySearch = document.getElementById('gallery-search');
  const settingsModal = document.getElementById('settings');
  const settingsTitle = document.getElementById('settings-title');
  const settingsBody = document.getElementById('settings-body');

  let layout = [];
  let editMode = false;
  const mounted = new Map();   // instance id -> { cleanup, node }

  // ------------------------------------------------------------ Görünüm

  const SETTINGS_FILE = 'settings.json';
  const THEME_ORDER = ['auto', 'light', 'dark'];
  const THEME_LABEL = { auto: 'Otomatik', light: 'Açık', dark: 'Koyu' };

  // Varsayılan koyu: sistem açık temaya geçse bile pano koyu kalsın.
  // Sisteme uymak isteyen sağ tık menüsünden "Otomatik"e alabilir.
  let prefs = { theme: 'dark', glass: true };
  let systemAppearance = { wallpaper: null, wallpaperSize: 'cover', theme: null };

  const savePrefs = () => call('store.write', { file: SETTINGS_FILE, data: prefs })
    .catch((e) => console.warn('Ayarlar kaydedilemedi:', e.message));

  function applyAppearance() {
    // "auto"da önce GNOME'un color-scheme ayarı, o yoksa tarayıcı tercihi.
    const auto = systemAppearance.theme
      || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    const theme = prefs.theme === 'auto' ? auto : prefs.theme;
    document.documentElement.dataset.theme = theme;

    // Cam efekti ancak bulanıklaştırılacak bir duvar kâğıdı varsa anlamlı.
    const wallpaper = systemAppearance.wallpaper;
    if (wallpaper) {
      backdrop.style.backgroundImage = `url("${wallpaper.replace(/"/g, '%22')}")`;
      backdrop.style.backgroundSize = systemAppearance.wallpaperSize || 'cover';
      // Kopya pencereye değil ekrana göre ölçeklenmeli: pencere ekrandan kısa
      // olduğu için "cover" farklı bir kırpma üretiyor ve alt kenarda gerçek
      // duvar kâğıdıyla arasında kayma oluşuyordu.
      backdrop.style.height = `${window.screen.height}px`;
    } else {
      backdrop.style.backgroundImage = '';
    }
    document.body.classList.toggle('glass', Boolean(prefs.glass && wallpaper));

    const themeButton = menu.querySelector('[data-action="theme"]');
    const glassButton = menu.querySelector('[data-action="glass"]');
    if (themeButton) themeButton.textContent = `Görünüm: ${THEME_LABEL[prefs.theme]}`;
    if (glassButton) glassButton.textContent = `Cam efekti: ${prefs.glass ? 'Açık' : 'Kapalı'}`;
  }

  async function loadAppearance() {
    try {
      const saved = await call('store.read', { file: SETTINGS_FILE });
      if (saved && typeof saved === 'object') prefs = Object.assign(prefs, saved);
    } catch (_) { /* varsayılanlarla devam */ }

    try {
      systemAppearance = await call('desktop.appearance');
    } catch (e) {
      console.warn('Görünüm okunamadı:', e.message);
    }

    try {
      const { workArea } = await call('desktop.screen');
      // Pencere ekranın tepesine konumlandığı için üst panelin kapladığı
      // şerit kadar aşağıdan başlamak gerekiyor.
      panelInset = Math.max(0, workArea?.y ?? 0);
      // İpucu şeridi de panelin altında kalmalı; konumunu CSS'ten alıyor.
      document.documentElement.style.setProperty('--panel-inset', `${panelInset}px`);
    } catch (e) {
      console.warn('Çalışma alanı okunamadı:', e.message);
    }

    applyAppearance();
  }

  // Duvar kâğıdı ya da GNOME teması değişince anında uy.
  window.Widgets.on('desktop.appearance', (data) => {
    if (data) systemAppearance = data;
    applyAppearance();
  });

  // ------------------------------------------------------------ Yerleşim G/Ç

  const uid = () => `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  async function loadLayout() {
    let saved = null;
    try {
      saved = await call('store.read', { file: LAYOUT_FILE });
    } catch (e) {
      console.warn('Yerleşim okunamadı:', e.message);
    }

    const items = Array.isArray(saved && saved.widgets) ? saved.widgets : DEFAULT_LAYOUT;
    layout = items
      .filter((item) => window.Widgets.get(item.type))
      .map((item) => {
        const merged = Object.assign(
          { id: uid(), size: 'medium', col: 0, row: 0, config: {} }, item);

        // Bir widget'ın desteklediği boyutlar sonradan değişebilir; kayıtlı
        // yerleşimde kalan geçersiz boyut içeriği kırpardı.
        const spec = window.Widgets.get(merged.type);
        if (!spec.sizes.includes(merged.size))
          merged.size = spec.sizes[0];

        return merged;
      });
  }

  let saveTimer = null;
  function saveLayout() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      call('store.write', {
        file: LAYOUT_FILE,
        data: {
          version: 1,
          widgets: layout.map(({ id, type, size, col, row, config }) =>
            ({ id, type, size, col, row, config })),
        },
      }).catch((e) => console.warn('Yerleşim kaydedilemedi:', e.message));
    }, 400);
  }

  // ------------------------------------------------------------ Konumlandırma

  // Sağ kenarda da boşluk kalsın diye iki yanın payı birden düşülüyor.
  const columns = () =>
    Math.max(1, Math.floor((board.clientWidth - pad() * 2 + GAP) / STEP));

  /**
   * Izgaranın sol başlangıcı.
   *
   * Sütun genişliği sabit olduğu için ekran genişliği ızgaraya tam bölünmez;
   * artan boşluk iki yana eşit dağıtılır, yoksa hepsi sağda birikirdi.
   * PAD_X burada alt sınır görevi görür.
   */
  function originX() {
    const content = columns() * STEP - GAP;
    return Math.max(pad(), Math.round((board.clientWidth - content) / 2));
  }

  function occupancy(exceptId) {
    const grid = new Set();
    for (const item of layout) {
      if (item.id === exceptId) continue;
      const { w, h } = SIZES[item.size] || SIZES.medium;
      for (let dx = 0; dx < w; dx++)
        for (let dy = 0; dy < h; dy++)
          grid.add(`${item.col + dx},${item.row + dy}`);
    }
    return grid;
  }

  function fits(grid, col, row, w, h) {
    if (col < 0 || row < 0 || col + w > columns()) return false;
    for (let dx = 0; dx < w; dx++)
      for (let dy = 0; dy < h; dy++)
        if (grid.has(`${col + dx},${row + dy}`)) return false;
    return true;
  }

  /** İstenen hücreden başlayarak dışa doğru en yakın boş yeri arar. */
  function nearestFree(item, wantCol, wantRow) {
    const { w, h } = SIZES[item.size] || SIZES.medium;
    const grid = occupancy(item.id);
    const maxCol = Math.max(0, columns() - w);

    if (fits(grid, wantCol, wantRow, w, h)) return { col: wantCol, row: wantRow };

    for (let radius = 1; radius <= 40; radius++) {
      for (let dRow = -radius; dRow <= radius; dRow++) {
        for (let dCol = -radius; dCol <= radius; dCol++) {
          if (Math.max(Math.abs(dRow), Math.abs(dCol)) !== radius) continue;
          const col = Math.min(maxCol, Math.max(0, wantCol + dCol));
          const row = Math.max(0, wantRow + dRow);
          if (fits(grid, col, row, w, h)) return { col, row };
        }
      }
    }
    return { col: 0, row: layout.length };   // son çare: en alta
  }

  /**
   * Izgaradan taşan widget'ları içeri alır.
   *
   * Yerleşim daha geniş bir ekranda kaydedilmiş olabilir; o hâlde sağdaki
   * widget'lar ekran dışına taşar ve kırpılır. Açılışta ve ekran boyutu
   * değişince çağrılır.
   * @returns {boolean} Bir şey taşındı mı.
   */
  function clampAll() {
    let moved = false;
    for (const item of layout) {
      const { w } = SIZES[item.size] || SIZES.medium;
      if (item.col >= 0 && item.col + w <= columns())
        continue;

      const spot = nearestFree(item, Math.max(0, columns() - w), item.row);
      item.col = spot.col;
      item.row = spot.row;
      moved = true;

      const entry = mounted.get(item.id);
      if (entry) place(entry.node, item);
    }
    return moved;
  }

  function place(node, item) {
    const { w, h } = SIZES[item.size] || SIZES.medium;
    node.style.left = `${originX() + item.col * STEP}px`;
    node.style.top = `${topInset() + item.row * STEP}px`;
    node.style.width = `${w * CELL + (w - 1) * GAP}px`;
    node.style.height = `${h * CELL + (h - 1) * GAP}px`;
  }

  // ------------------------------------------------------------ Oluşturma

  function mount(item) {
    const spec = window.Widgets.get(item.type);
    if (!spec) return null;

    const body = el('div', { class: 'widget-body' });
    const node = el('div', {
      class: `widget widget--${item.size} widget--${item.type}`,
      'data-id': item.id,
      'data-type': item.type,
    }, [
      body,
      el('button', {
        class: 'widget-chip widget-remove',
        title: 'Kaldır',
        onclick: (e) => { e.stopPropagation(); removeWidget(item.id); },
      }, '✕'),
      // Ayarı olmayan ve tek boyutlu widget'ta dişliyi göstermenin anlamı yok.
      (typeof spec.settings === 'function' || spec.sizes.length > 1) &&
        el('button', {
          class: 'widget-chip widget-settings',
          title: 'Ayarlar',
          onclick: (e) => { e.stopPropagation(); openSettings(item); },
        }, '⚙'),
    ]);

    // Yüzey, widget'ın macOS'taki kimlik zemini (mavi hava kartı, sarı not…).
    if (spec.surface) node.classList.add(`widget--surface-${spec.surface}`);
    if (spec.accent) node.style.setProperty('--accent', spec.accent);
    place(node, item);
    board.appendChild(node);

    const ctx = {
      root: body,
      node,
      size: item.size,
      config: item.config || {},
      saveConfig(patch) {
        item.config = Object.assign({}, item.config, patch);
        saveLayout();
      },
      openSettings: () => openSettings(item),
    };

    let cleanup = null;
    try {
      cleanup = spec.mount(ctx);
    } catch (e) {
      console.error(`[${item.type}] mount hatası`, e);
      body.appendChild(el('div', { class: 'widget-error', text: 'Yüklenemedi' }));
    }

    mounted.set(item.id, { cleanup, node });
    return node;
  }

  function unmount(id) {
    const entry = mounted.get(id);
    if (!entry) return;
    if (typeof entry.cleanup === 'function') {
      try { entry.cleanup(); } catch (e) { console.error(e); }
    }
    entry.node.remove();
    mounted.delete(id);
  }

  function render() {
    for (const id of Array.from(mounted.keys())) unmount(id);
    for (const item of layout) mount(item);
    updateBoardHeight();
  }

  function updateBoardHeight() {
    const bottom = layout.reduce((max, item) => {
      const { h } = SIZES[item.size] || SIZES.medium;
      return Math.max(max, (item.row + h) * STEP);
    }, 0);
    board.style.minHeight = `${topInset() + bottom + GAP}px`;
  }

  /** Ekranda tamamen görünen son satırın indeksi. */
  function lastVisibleRow(height) {
    const usable = board.clientHeight - topInset();
    return Math.floor((usable + GAP) / STEP) - height;
  }

  function addWidget(type, size) {
    const spec = window.Widgets.get(type);
    if (!spec) return;
    const chosen = size || spec.sizes[0];
    const item = { id: uid(), type, size: chosen, col: 0, row: 0, config: {} };

    // nearestFree satır sayısını sınırlamaz; ekranın altına düşen bir yer
    // seçerse widget sessizce kırpılırdı. Böyle bir durumda ilk görünür boş
    // hücre aranır, o da yoksa bulunan yere yerleştirilir.
    const { h } = SIZES[chosen] || SIZES.medium;
    let spot = nearestFree(item, 0, 0);

    if (spot.row > lastVisibleRow(h)) {
      const grid = occupancy(item.id);
      const { w } = SIZES[chosen] || SIZES.medium;
      search:
      for (let row = 0; row <= lastVisibleRow(h); row++) {
        for (let col = 0; col + w <= columns(); col++) {
          if (fits(grid, col, row, w, h)) { spot = { col, row }; break search; }
        }
      }
    }

    item.col = spot.col;
    item.row = spot.row;
    layout.push(item);
    mount(item);
    updateBoardHeight();
    saveLayout();
  }

  function removeWidget(id) {
    unmount(id);
    layout = layout.filter((item) => item.id !== id);
    updateBoardHeight();
    saveLayout();
  }

  function resizeWidget(id, size) {
    const item = layout.find((w) => w.id === id);
    if (!item || !SIZES[size]) return;
    unmount(id);
    item.size = size;
    const spot = nearestFree(item, item.col, item.row);
    item.col = spot.col;
    item.row = spot.row;
    mount(item);
    updateBoardHeight();
    saveLayout();
  }

  // ------------------------------------------------------------ Sürükleme

  let drag = null;

  board.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const node = event.target.closest('.widget');
    if (!node) return;

    // Düzenleme modu dışında etkileşimli öğeler normal çalışsın.
    const interactive = event.target.closest('button, input, textarea, a, [data-interactive]');
    if (!editMode && interactive) return;
    if (!editMode && !event.ctrlKey) return;
    // Rozetler (✕ / ⚙) sürüklemeyi değil kendi eylemlerini tetiklemeli.
    if (event.target.closest('.widget-chip')) return;

    const item = layout.find((w) => w.id === node.dataset.id);
    if (!item) return;

    event.preventDefault();
    node.setPointerCapture(event.pointerId);
    node.classList.add('dragging');

    drag = {
      item,
      node,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: originX() + item.col * STEP,
      originTop: topInset() + item.row * STEP,
    };
  });

  board.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    drag.node.style.left = `${drag.originLeft + dx}px`;
    drag.node.style.top = `${drag.originTop + dy}px`;
  });

  function endDrag(event) {
    if (!drag) return;
    const { item, node } = drag;
    const left = parseFloat(node.style.left);
    const top = parseFloat(node.style.top);
    const spot = nearestFree(item,
      Math.round((left - originX()) / STEP),
      Math.round((top - topInset()) / STEP));
    item.col = spot.col;
    item.row = spot.row;
    place(node, item);
    node.classList.remove('dragging');
    try { node.releasePointerCapture(event.pointerId); } catch (_) {}
    drag = null;
    updateBoardHeight();
    saveLayout();
  }

  board.addEventListener('pointerup', endDrag);
  board.addEventListener('pointercancel', endDrag);

  // ------------------------------------------------------------ Düzenleme modu

  function setEditMode(value) {
    editMode = value;
    document.body.classList.toggle('editing', editMode);
    hint.textContent = editMode
      ? 'Düzenleme modu — sürükleyin, boyut için widget\'a çift tıklayın. Çıkmak: Esc'
      : 'Düzenlemek için sağ tıklayın';
    hint.classList.toggle('visible', editMode);
  }

  board.addEventListener('dblclick', (event) => {
    const node = event.target.closest('.widget');
    if (!node || !editMode) return;
    const item = layout.find((w) => w.id === node.dataset.id);
    const spec = item && window.Widgets.get(item.type);
    if (!spec || spec.sizes.length < 2) return;

    const index = spec.sizes.indexOf(item.size);
    resizeWidget(item.id, spec.sizes[(index + 1) % spec.sizes.length]);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      setEditMode(false);
      hideMenu();
      closeModal(gallery);
      closeModal(settingsModal);
    }
  });

  // ------------------------------------------------------------ Bağlam menüsü

  function showMenu(x, y) {
    menu.hidden = false;
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(x, window.innerWidth - rect.width - 8)}px`;
    menu.style.top = `${Math.min(y, window.innerHeight - rect.height - 8)}px`;
  }

  const hideMenu = () => { menu.hidden = true; };

  document.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    showMenu(event.clientX, event.clientY);
  });

  document.addEventListener('pointerdown', (event) => {
    if (!menu.hidden && !menu.contains(event.target)) hideMenu();
  }, true);

  menu.addEventListener('click', (event) => {
    const action = event.target.dataset.action;
    if (!action) return;

    // Bunlar döngüsel anahtar; etkisi görülebilsin diye menü açık kalır.
    if (action !== 'theme' && action !== 'glass') hideMenu();

    if (action === 'add') openGallery();
    else if (action === 'edit') setEditMode(!editMode);
    else if (action === 'snap') snapAll();
    else if (action === 'reset') resetLayout();
    else if (action === 'theme') {
      prefs.theme = THEME_ORDER[(THEME_ORDER.indexOf(prefs.theme) + 1) % THEME_ORDER.length];
      applyAppearance();
      savePrefs();
    } else if (action === 'glass') {
      prefs.glass = !prefs.glass;
      applyAppearance();
      savePrefs();
    }
    else if (action === 'reload') call('desktop.reload');
    else if (action === 'quit') call('desktop.quit');
  });

  /** Panoyu fabrika yerleşimine döndürür (notlar ve anımsatıcılar korunur). */
  function resetLayout() {
    layout = DEFAULT_LAYOUT
      .filter((item) => window.Widgets.get(item.type))
      .map((item) => Object.assign({ id: uid(), config: {} }, item));
    render();
    saveLayout();
  }

  /** Boşlukları toplayıp her şeyi sol üstten yeniden istifler. */
  function snapAll() {
    const ordered = layout.slice().sort((a, b) => (a.row - b.row) || (a.col - b.col));
    const placed = [];
    for (const item of ordered) {
      const { w, h } = SIZES[item.size] || SIZES.medium;
      let found = null;
      for (let row = 0; row < 200 && !found; row++) {
        for (let col = 0; col + w <= columns(); col++) {
          const grid = new Set();
          for (const other of placed) {
            const size = SIZES[other.size] || SIZES.medium;
            for (let dx = 0; dx < size.w; dx++)
              for (let dy = 0; dy < size.h; dy++)
                grid.add(`${other.col + dx},${other.row + dy}`);
          }
          if (fits(grid, col, row, w, h)) { found = { col, row }; break; }
        }
      }
      if (found) { item.col = found.col; item.row = found.row; }
      placed.push(item);
    }
    for (const item of layout) {
      const entry = mounted.get(item.id);
      if (entry) place(entry.node, item);
    }
    updateBoardHeight();
    saveLayout();
  }

  // ------------------------------------------------------------ Galeri

  function openGallery() {
    galleryList.innerHTML = '';
    const specs = window.Widgets.all();
    const groups = new Map();
    for (const spec of specs) {
      if (!groups.has(spec.category)) groups.set(spec.category, []);
      groups.get(spec.category).push(spec);
    }

    for (const [category, items] of groups) {
      galleryList.appendChild(el('h3', { class: 'gallery-group', text: category }));
      const row = el('div', { class: 'gallery-row' });
      for (const spec of items) {
        row.appendChild(el('button', {
          class: 'gallery-card',
          'data-name': `${spec.name} ${spec.category}`.toLowerCase(),
          onclick: () => { addWidget(spec.type); closeModal(gallery); },
        }, [
          el('span', { class: 'gallery-icon', text: spec.icon || '▦' }),
          el('span', { class: 'gallery-name', text: spec.name }),
          el('span', { class: 'gallery-desc', text: spec.description || '' }),
          el('span', {
            class: 'gallery-sizes',
            text: spec.sizes.map((s) => (SIZES[s] || {}).label || s).join(' · '),
          }),
        ]));
      }
      galleryList.appendChild(row);
    }

    gallerySearch.value = '';
    gallery.hidden = false;
    gallerySearch.focus();
  }

  gallerySearch.addEventListener('input', () => {
    const query = gallerySearch.value.trim().toLowerCase();
    for (const card of galleryList.querySelectorAll('.gallery-card'))
      card.hidden = query && !card.dataset.name.includes(query);
    for (const group of galleryList.querySelectorAll('.gallery-row')) {
      const visible = Array.from(group.children).some((card) => !card.hidden);
      group.hidden = !visible;
      if (group.previousElementSibling) group.previousElementSibling.hidden = !visible;
    }
  });

  const closeModal = (node) => { node.hidden = true; };

  for (const modal of [gallery, settingsModal]) {
    modal.addEventListener('click', (event) => {
      if (event.target === modal || event.target.hasAttribute('data-close'))
        closeModal(modal);
    });
  }

  // ------------------------------------------------------------ Widget ayarları

  function openSettings(item) {
    const spec = window.Widgets.get(item.type);
    settingsTitle.textContent = `${spec.name} ayarları`;
    settingsBody.innerHTML = '';

    if (spec.sizes.length > 1) {
      const row = el('div', { class: 'setting-row' }, [
        el('label', { text: 'Boyut' }),
        el('div', { class: 'size-choices' }, spec.sizes.map((size) =>
          el('button', {
            class: `size-choice${size === item.size ? ' active' : ''}`,
            onclick: () => { resizeWidget(item.id, size); closeModal(settingsModal); },
            text: (SIZES[size] || {}).label || size,
          }))),
      ]);
      settingsBody.appendChild(row);
    }

    if (typeof spec.settings === 'function') {
      spec.settings({
        root: settingsBody,
        config: item.config || {},
        save(patch) {
          item.config = Object.assign({}, item.config, patch);
          saveLayout();
          unmount(item.id);
          mount(item);
        },
        close: () => closeModal(settingsModal),
      });
    }

    settingsModal.hidden = false;
  }

  // ------------------------------------------------------------ Başlangıç

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (clampAll()) { updateBoardHeight(); saveLayout(); }
    }, 200);
  });

  // İlk çizimde iskelet doğru ölçüde olsun; tercih okununca yeniden uygulanır.
  applyScale();

  loadAppearance()
    .then(() => applyScale(prefs.scale))
    .then(loadLayout)
    .then(() => {
      // Kırpılmayı önlemek için çizimden önce ızgaraya sığdır.
      if (clampAll()) saveLayout();
      render();
      setEditMode(false);
    });

  window.Board = { addWidget, removeWidget, resizeWidget, openGallery, openSettings, snapAll };
})();
