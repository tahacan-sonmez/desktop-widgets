/* Borsa, Kripto ve Döviz. */
(function () {
  'use strict';
  const { define, call, el, svg, fmt, scheduler } = window.Widgets;

  /** Kapanış serisinden ince bir kıvılcım grafiği üretir. */
  function sparkline(values, rising) {
    if (!values || values.length < 2) return el('span');
    const min = Math.min.apply(null, values);
    const max = Math.max.apply(null, values);
    const span = max - min || 1;
    const points = values.map((value, i) => {
      const x = (i / (values.length - 1)) * 100;
      const y = 26 - ((value - min) / span) * 24;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(' ');

    return svg(`
      <svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none">
        <polyline points="${points}" fill="none"
                  stroke="${rising ? 'var(--green)' : 'var(--red)'}"
                  stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
      </svg>
    `);
  }

  const signed = (value, digits) =>
    value === null || value === undefined ? '—'
      : `${value >= 0 ? '+' : ''}${fmt.number(value, digits === undefined ? 2 : digits)}`;

  // -------------------------------------------------------------- Borsa

  define({
    type: 'stocks',
    name: 'Borsa',
    icon: '📈',
    category: 'Piyasalar',
    description: 'Hisse ve endeksler, kıvılcım grafikli.',
    sizes: ['medium', 'large'],

    settings(ctx) {
      const value = (ctx.config.symbols || ['AAPL', 'MSFT', 'NVDA', 'XU100.IS']).join(', ');
      const input = el('input', { type: 'text', value });
      input.addEventListener('change', () => {
        const symbols = input.value.split(',').map((s) => s.trim()).filter(Boolean);
        ctx.save({ symbols });
        ctx.close();
      });
      ctx.root.appendChild(el('div', { class: 'setting-row' }, [
        el('label', { text: 'Semboller (virgülle ayırın)' }), input,
        el('span', {
          class: 'setting-hint',
          text: 'Yahoo Finance sembolleri: AAPL, BTC-USD, XU100.IS, THYAO.IS, EURTRY=X …',
        }),
      ]));
    },

    mount(ctx) {
      ctx.root.classList.add('stocks');
      const list = el('div', { class: 'mk-list' });
      ctx.root.append(el('div', { class: 'widget-title', text: 'Borsa' }), list);

      return scheduler.every(300, () => {
        call('feeds.stocks', { symbols: ctx.config.symbols }).then((quotes) => {
          list.innerHTML = '';
          // Her satır sembol + şirket adı olmak üzere iki satırlık; orta boy
          // karta üçten fazlası sığmıyor ve baştaki/sondaki satır kırpılıyordu.
          const limit = ctx.size === 'large' ? 7 : 3;

          for (const quote of quotes.slice(0, limit)) {
            if (quote.error) {
              list.appendChild(el('div', { class: 'mk-row error' }, [
                el('span', { class: 'mk-symbol', text: quote.symbol }),
                el('span', { class: 'mk-note', text: 'alınamadı' }),
              ]));
              continue;
            }

            const rising = (quote.change ?? 0) >= 0;
            list.appendChild(el('div', { class: 'mk-row' }, [
              el('div', { class: 'mk-ident' }, [
                el('span', { class: 'mk-symbol', text: quote.symbol }),
                el('span', { class: 'mk-name', text: quote.name, title: quote.name }),
              ]),
              sparkline(quote.sparkline, rising),
              el('div', { class: 'mk-values' }, [
                el('span', { class: 'mk-price', text: fmt.number(quote.price, 2) }),
                el('span', {
                  class: `mk-change ${rising ? 'up' : 'down'}`,
                  text: `${signed(quote.changePercent)}%`,
                }),
              ]),
            ]));
          }
        }).catch((error) => { list.textContent = error.message; });
      });
    },
  });

  // ------------------------------------------------------------- Kripto

  // CoinGecko kimliğinden ticker'a. Eşleşmeyende ilk üç harf kullanılır ki
  // listede olmayan bir coin de bir şekilde görünsün.
  const TICKERS = {
    bitcoin: 'BTC', ethereum: 'ETH', solana: 'SOL', cardano: 'ADA',
    ripple: 'XRP', dogecoin: 'DOGE', polkadot: 'DOT', litecoin: 'LTC',
    chainlink: 'LINK', avalanche: 'AVAX', tron: 'TRX', monero: 'XMR',
    'binancecoin': 'BNB', 'avalanche-2': 'AVAX', 'matic-network': 'POL',
  };
  const ticker = (id) => TICKERS[id] || id.slice(0, 4).toUpperCase();

  define({
    type: 'crypto',
    name: 'Kripto',
    icon: '₿',
    category: 'Piyasalar',
    description: 'Bitcoin, Ethereum ve arkadaşları.',
    sizes: ['small', 'medium'],
    accent: '#ff9f0a',

    settings(ctx) {
      const value = (ctx.config.ids || ['bitcoin', 'ethereum', 'solana']).join(', ');
      const input = el('input', { type: 'text', value });
      input.addEventListener('change', () => {
        ctx.save({ ids: input.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) });
        ctx.close();
      });
      ctx.root.appendChild(el('div', { class: 'setting-row' }, [
        el('label', { text: 'CoinGecko kimlikleri' }), input,
        el('span', { class: 'setting-hint', text: 'Örn: bitcoin, ethereum, solana, cardano' }),
      ]));
    },

    mount(ctx) {
      ctx.root.classList.add('crypto');
      const list = el('div', { class: 'mk-list compact' });
      ctx.root.append(el('div', { class: 'widget-title', text: 'Kripto' }), list);

      return scheduler.every(180, () => {
        call('feeds.crypto', { ids: ctx.config.ids }).then((coins) => {
          list.innerHTML = '';
          for (const coin of coins.slice(0, ctx.size === 'small' ? 3 : 5)) {
            const rising = (coin.change24h ?? 0) >= 0;
            list.appendChild(el('div', { class: 'mk-row' }, [
              el('span', { class: 'mk-symbol', text: ticker(coin.id) }),
              el('span', { class: 'mk-price', text: `$${fmt.number(coin.usd, coin.usd > 100 ? 0 : 2)}` }),
              el('span', {
                class: `mk-change ${rising ? 'up' : 'down'}`,
                text: `${signed(coin.change24h, 1)}%`,
              }),
            ]));
          }
        }).catch((error) => { list.textContent = error.message; });
      });
    },
  });

  // -------------------------------------------------------------- Döviz

  define({
    type: 'currency',
    name: 'Döviz',
    icon: '💱',
    category: 'Piyasalar',
    description: 'Merkez bankası referans kurları.',
    sizes: ['small', 'medium'],
    accent: '#30d158',

    settings(ctx) {
      const base = el('input', { type: 'text', value: ctx.config.base || 'USD' });
      const targets = el('input', {
        type: 'text',
        value: (ctx.config.targets || ['TRY', 'EUR', 'GBP']).join(', '),
      });
      const apply = () => {
        ctx.save({
          base: base.value.trim().toUpperCase() || 'USD',
          targets: targets.value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
        });
        ctx.close();
      };
      base.addEventListener('change', apply);
      targets.addEventListener('change', apply);

      ctx.root.append(
        el('div', { class: 'setting-row' }, [el('label', { text: 'Temel para birimi' }), base]),
        el('div', { class: 'setting-row' }, [el('label', { text: 'Hedefler' }), targets])
      );
    },

    mount(ctx) {
      ctx.root.classList.add('currency');
      const title = el('div', { class: 'widget-title', text: 'Döviz' });
      const list = el('div', { class: 'mk-list compact' });
      const stamp = el('div', { class: 'mk-stamp' });
      ctx.root.append(title, list, stamp);

      return scheduler.every(1800, () => {
        call('feeds.currency', { base: ctx.config.base, targets: ctx.config.targets })
          .then((data) => {
            title.textContent = `1 ${data.base}`;
            list.innerHTML = '';
            for (const rate of data.rates) {
              list.appendChild(el('div', { class: 'mk-row' }, [
                el('span', { class: 'mk-symbol', text: rate.code }),
                el('span', { class: 'mk-price', text: fmt.number(rate.rate, 4) }),
              ]));
            }
            stamp.textContent = data.date || '';
          })
          .catch((error) => { list.textContent = error.message; });
      });
    },
  });
})();
