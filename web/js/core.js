/*
 * Widget çatısı: kayıt defteri, GJS köprüsü sarmalayıcısı, zamanlayıcı,
 * biçimlendirme ve DOM yardımcıları.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------ Köprü

  const call = (method, params) => {
    if (!window.__bridge) return Promise.reject(new Error('Köprü hazır değil'));
    return window.__bridge.call(method, params);
  };

  const on = (event, fn) => window.__bridge ? window.__bridge.on(event, fn) : () => {};

  // ------------------------------------------------------------ DOM

  function el(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (key === 'class') node.className = value;
        else if (key === 'html') node.innerHTML = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
        else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
        else if (value !== null && value !== undefined) node.setAttribute(key, value);
      }
    }
    for (const child of [].concat(children || [])) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  const svg = (markup) => {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = markup.trim();
    return wrapper.firstElementChild;
  };

  // ------------------------------------------------------------ Biçimlendirme

  const LOCALE = 'tr-TR';

  const fmt = {
    time: (date, opts) => new Intl.DateTimeFormat(LOCALE,
      opts || { hour: '2-digit', minute: '2-digit' }).format(date),

    // opts verilirse varsayılanlar tamamen değişir — {month, year} istendiğinde
    // araya varsayılan "gün" alanının sızmaması için.
    date: (date, opts) => new Intl.DateTimeFormat(LOCALE,
      opts || { day: 'numeric', month: 'long' }).format(date),

    weekday: (date, style) => new Intl.DateTimeFormat(LOCALE,
      { weekday: style || 'long' }).format(date),

    bytes(value) {
      if (!value && value !== 0) return '—';
      const units = ['B', 'KB', 'MB', 'GB', 'TB'];
      let index = 0;
      let n = value;
      while (n >= 1024 && index < units.length - 1) { n /= 1024; index++; }
      return `${n < 10 && index > 0 ? n.toFixed(1) : Math.round(n)} ${units[index]}`;
    },

    rate: (bytesPerSecond) => `${fmt.bytes(bytesPerSecond)}/sn`,

    number: (value, digits) => value === null || value === undefined || Number.isNaN(value)
      ? '—'
      : new Intl.NumberFormat(LOCALE, {
          minimumFractionDigits: digits === undefined ? 0 : digits,
          maximumFractionDigits: digits === undefined ? 2 : digits,
        }).format(value),

    percent: (value, digits) => value === null || value === undefined
      ? '—'
      : `%${fmt.number(value, digits === undefined ? 0 : digits)}`,

    duration(seconds) {
      if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
      const total = Math.max(0, Math.round(seconds));
      const days = Math.floor(total / 86400);
      const hours = Math.floor((total % 86400) / 3600);
      const minutes = Math.floor((total % 3600) / 60);
      if (days) return `${days} gün ${hours} sa`;
      if (hours) return `${hours} sa ${minutes} dk`;
      return `${minutes} dk`;
    },

    clock(seconds) {
      if (!Number.isFinite(seconds)) return '0:00';
      const total = Math.max(0, Math.round(seconds));
      const minutes = Math.floor(total / 60);
      const rest = total % 60;
      return `${minutes}:${String(rest).padStart(2, '0')}`;
    },

    relative(timestamp) {
      if (!timestamp) return '';
      const diff = Math.round((timestamp - Date.now()) / 1000);
      const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
      const steps = [
        [60, 'second', 1],
        [3600, 'minute', 60],
        [86400, 'hour', 3600],
        [604800, 'day', 86400],
      ];
      const abs = Math.abs(diff);
      for (const [limit, unit, divisor] of steps) {
        if (abs < limit) return rtf.format(Math.round(diff / divisor), unit);
      }
      return rtf.format(Math.round(diff / 604800), 'week');
    },
  };

  // ------------------------------------------------------------ Zamanlayıcı
  //
  // Her widget kendi setInterval'ini kurmak yerine tek bir tik kaynağına
  // abone olur: pencere gizliyken iş yapılmaz, tikler hizalıdır.

  const scheduler = (() => {
    const subscribers = new Set();
    let timer = null;

    function tick() {
      const now = Date.now();
      for (const sub of subscribers) {
        if (now - sub.last < sub.interval) continue;
        sub.last = now;
        try { sub.fn(); } catch (e) { console.error('[tick]', e); }
      }
    }

    function ensureRunning() {
      if (timer === null && subscribers.size)
        timer = setInterval(tick, 250);
      if (timer !== null && !subscribers.size) {
        clearInterval(timer);
        timer = null;
      }
    }

    return {
      every(seconds, fn, { immediate = true } = {}) {
        const sub = { interval: seconds * 1000, fn, last: immediate ? -Infinity : Date.now() };
        subscribers.add(sub);
        ensureRunning();
        if (immediate) { try { fn(); } catch (e) { console.error('[tick]', e); } sub.last = Date.now(); }
        return () => { subscribers.delete(sub); ensureRunning(); };
      },
    };
  })();

  // ------------------------------------------------------------ Kayıt defteri

  const registry = new Map();

  /**
   * Bir widget türü tanımlar.
   * @param {object} spec
   * @param {string} spec.type      Benzersiz kimlik.
   * @param {string} spec.name      Galeride görünen ad.
   * @param {string} spec.category  Galeri grubu.
   * @param {string[]} spec.sizes   Desteklenen boyutlar: small|medium|large|wide.
   * @param {(ctx) => void} spec.mount  Widget'ı kurar; temizleyici döndürebilir.
   */
  function define(spec) {
    if (!spec.type) throw new Error('widget.type gerekli');
    registry.set(spec.type, Object.assign({
      sizes: ['medium'],
      category: 'Diğer',
      accent: null,
    }, spec));
  }

  const Widgets = {
    define,
    get: (type) => registry.get(type),
    all: () => Array.from(registry.values()),
    call, on, el, svg, fmt, scheduler,
    locale: LOCALE,
  };

  window.Widgets = Widgets;
})();
