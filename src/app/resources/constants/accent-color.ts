import { AccentColorOption } from '@resources/interfaces/accent-color';
import { AccentColorId } from '@resources/models/accent-color';

export const ACCENT_COLOR_STORAGE_KEY = 'looper.accentColor';

// Each colour passes 4.5:1 as text on the lightest panel (#34383d) and with the dark
// on-LED text on top of it. Listed in Settings in this order.
export const ACCENT_COLORS: Readonly<Record<AccentColorId, AccentColorOption>> = {
  green: { id: 'green', label: 'Green', color: '#32d74b', dimColor: '#1d4d27' },
  teal: { id: 'teal', label: 'Teal', color: '#40cbe0', dimColor: '#1a4a52' },
  blue: { id: 'blue', label: 'Blue', color: '#5ea8ff', dimColor: '#1d3a5c' },
  purple: { id: 'purple', label: 'Purple', color: '#bf8cff', dimColor: '#40305c' },
  pink: { id: 'pink', label: 'Pink', color: '#ff6fae', dimColor: '#5c2640' },
  yellow: { id: 'yellow', label: 'Yellow', color: '#ffd60a', dimColor: '#5c4d10' },
};

export const DEFAULT_ACCENT_COLOR: AccentColorId = 'green';
