// Default theme. Copy this file to make a new theme, change tokens/defaults, import it in src/app.js.
import { defineTheme } from '../look.js';

defineTheme({
  id: 'clean',
  name: 'Clean',
  defaults: { fx: 'pop', sound: 'soft', pack: 'pocket' },
  tokens: {
    base: {
      radius: '16px',
      font: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
      mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      'grid-size': '24px',
      'qr-ink': '#1B1820', 'qr-paper': '#FFFFFF', // dark on light in both modes: a scanner may not read the reverse
    },
    light: {
      bg: '#F7F3EC', grid: 'rgba(140,110,70,.10)', glow: 'rgba(255,236,210,.9)',
      card: '#FFFFFF', text: '#2B2730', muted: '#8C8592', line: '#DDD5C9', hair: '#EEE8DF', edge: '#C2B6A4',
      accent: '#6E77EE', 'accent-soft': '#ECEEFF', 'on-accent': '#FFFFFF', code: '#F7F4EF',
      peach: '#FFC9A8', peri: '#A9B4FF', mint: '#A8E6C4', butter: '#FFE08A', rose: '#FFB3B8', 'wait-line': '#E3B23C',
      'peach-t': '#A4512C', 'peri-t': '#4C55C9', 'mint-t': '#25764E', 'butter-t': '#8A6A0E', 'rose-t': '#B23A48',
      note: '#FFF4BF', 'note-text': '#4A4128', disc: '#2B2730',
      shadow: '0 1px 2px rgba(60,40,20,.06), 0 8px 24px rgba(60,40,20,.08)',
      'shadow-hi': '0 2px 4px rgba(60,40,20,.08), 0 16px 40px rgba(60,40,20,.14)',
    },
    dark: {
      bg: '#15171D', grid: 'rgba(255,255,255,.035)', glow: 'rgba(110,119,238,.10)',
      card: '#1E2129', text: '#E8E6EF', muted: '#8D8B9B', line: '#363A47', hair: '#2A2E39', edge: '#4D5262',
      accent: '#9AA3FF', 'accent-soft': '#2A2E48', 'on-accent': '#15171D', code: '#171A21',
      peach: '#D9A587', peri: '#8E98E6', mint: '#86C4A3', butter: '#D8BD6E', rose: '#D68D93', 'wait-line': '#D8BD6E',
      'peach-t': '#F0B794', 'peri-t': '#B5BCFF', 'mint-t': '#97D9B5', 'butter-t': '#EBD08A', 'rose-t': '#F0A4AA',
      note: '#4A4430', 'note-text': '#F3E9C4', disc: '#0D0E12',
      shadow: 'inset 0 1px 0 rgba(255,255,255,.04), 0 8px 24px rgba(0,0,0,.35)',
      'shadow-hi': 'inset 0 1px 0 rgba(255,255,255,.06), 0 18px 44px rgba(0,0,0,.5)',
    },
  },
});
