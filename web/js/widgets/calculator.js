/* Hesap Makinesi — macOS tuş takımı düzeni. */
(function () {
  'use strict';
  const { define, el, fmt } = window.Widgets;

  const KEYS = [
    ['AC', 'op'], ['±', 'op'], ['%', 'op'], ['÷', 'accent'],
    ['7', ''], ['8', ''], ['9', ''], ['×', 'accent'],
    ['4', ''], ['5', ''], ['6', ''], ['−', 'accent'],
    ['1', ''], ['2', ''], ['3', ''], ['+', 'accent'],
    ['0', 'wide'], [',', ''], ['=', 'accent'],
  ];

  define({
    type: 'calculator',
    surface: 'card',
    name: 'Hesap Makinesi',
    icon: '🧮',
    category: 'Araçlar',
    description: 'Dört işlem, yüzde ve işaret değiştirme.',
    // Ekran + beş sıra tuş orta boy karta sığmıyor, ekran satırı eziliyordu.
    sizes: ['large', 'xlarge'],

    mount(ctx) {
      ctx.root.classList.add('calc');

      const display = el('div', { class: 'calc-display', text: '0' });
      const pad = el('div', { class: 'calc-pad' });
      ctx.root.append(display, pad);

      // accumulator: bekleyen sol operand, pending: bekleyen işlem
      let entry = '0';
      let accumulator = null;
      let pending = null;
      let fresh = true;      // sonraki rakam yeni bir sayı başlatsın mı

      const show = () => {
        const value = Number(entry.replace(',', '.'));
        display.textContent = Number.isFinite(value) && entry !== '-'
          ? fmt.number(value, undefined)
          : entry;
      };

      const apply = (left, right, op) => {
        switch (op) {
          case '+': return left + right;
          case '−': return left - right;
          case '×': return left * right;
          case '÷': return right === 0 ? NaN : left / right;
          default: return right;
        }
      };

      function press(key) {
        if (/[0-9]/.test(key)) {
          entry = (fresh || entry === '0') ? key : entry + key;
          fresh = false;
        } else if (key === ',') {
          if (fresh) { entry = '0,'; fresh = false; }
          else if (!entry.includes(',')) entry += ',';
        } else if (key === 'AC') {
          entry = '0'; accumulator = null; pending = null; fresh = true;
        } else if (key === '±') {
          entry = entry.startsWith('-') ? entry.slice(1) : `-${entry}`;
        } else if (key === '%') {
          entry = String(Number(entry.replace(',', '.')) / 100).replace('.', ',');
          fresh = true;
        } else if (['+', '−', '×', '÷'].includes(key)) {
          const value = Number(entry.replace(',', '.'));
          accumulator = accumulator === null || fresh ? value : apply(accumulator, value, pending);
          if (!fresh) entry = String(accumulator).replace('.', ',');
          pending = key;
          fresh = true;
        } else if (key === '=') {
          const value = Number(entry.replace(',', '.'));
          if (pending !== null && accumulator !== null) {
            const result = apply(accumulator, value, pending);
            entry = Number.isFinite(result) ? String(result).replace('.', ',') : 'Hata';
            accumulator = null;
            pending = null;
          }
          fresh = true;
        }
        show();

        // Etkin işlem tuşunu vurgula.
        for (const button of pad.children)
          button.classList.toggle('active', pending !== null && button.textContent === pending && fresh);
      }

      for (const [label, variant] of KEYS) {
        pad.appendChild(el('button', {
          class: `calc-key ${variant}`,
          'data-interactive': '',
          text: label,
          onclick: () => press(label),
        }));
      }

      const onKey = (event) => {
        if (!ctx.node.matches(':hover')) return;
        const map = { '/': '÷', '*': '×', '-': '−', 'Enter': '=', 'Escape': 'AC',
                      'Backspace': 'AC', '.': ',', ',': ',' };
        const key = map[event.key] || event.key;
        if (/^[0-9]$/.test(key) || ['÷', '×', '−', '+', '=', 'AC', ',', '%'].includes(key)) {
          event.preventDefault();
          press(key);
        }
      };
      document.addEventListener('keydown', onKey);

      show();
      return () => document.removeEventListener('keydown', onKey);
    },
  });
})();
