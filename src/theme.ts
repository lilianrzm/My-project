import type { AppStyle, Appearance, FontSet, Palette } from './domain/types';
import { DEFAULT_APPEARANCE } from './domain/types';

/**
 * Sistema de temas: la apariencia se aplica como atributos en <html>
 * (data-palette, data-font, data-radius) y tokens.css resuelve las variables.
 *
 * La fuente de verdad es IndexedDB (Configuración). Se guarda además una copia mínima en
 * localStorage solo para aplicarla ANTES de que cargue la app (script en index.html) y así
 * evitar el destello del tema predeterminado.
 */
export const APPEARANCE_MIRROR_KEY = 'tde-appearance';

export const PALETTES: { id: Palette; name: string; bg: string; accent: string; secondary: string }[] = [
  { id: 'sorbet', name: 'Sorbete', bg: '#FFFAF7', accent: '#EC8FA3', secondary: '#FFE1E8' },
  { id: 'olive', name: 'Olive & Blush', bg: '#FAF9F6', accent: '#81866A', secondary: '#F2DDE2' },
  { id: 'rose', name: 'Rose & Cream', bg: '#FFF9F7', accent: '#AD7785', secondary: '#F4DCE2' },
  { id: 'sage', name: 'Sage & Linen', bg: '#FAF9F3', accent: '#718878', secondary: '#E5EAD9' },
  { id: 'blue', name: 'Blue & Ivory', bg: '#FAFAF7', accent: '#758BA1', secondary: '#E4EAF0' },
  { id: 'paper', name: 'Papel y tinta', bg: '#FBF5EA', accent: '#9C6B4E', secondary: '#F1E4CF' },
];

export const FONT_SETS: { id: FontSet; name: string; display: string; body: string; note: string }[] = [
  { id: 'playful', name: 'Playful Minimalism', display: "'Outfit'", body: "'Plus Jakarta Sans'", note: 'Outfit + Plus Jakarta Sans' },
  { id: 'editorial', name: 'Editorial', display: "'Instrument Serif'", body: "'Instrument Sans'", note: 'Instrument Serif + Instrument Sans' },
  { id: 'clean', name: 'Clean', display: "'Inter'", body: "'Inter'", note: 'Inter' },
  { id: 'diary', name: 'Diario', display: "'Caveat'", body: "'Lora'", note: 'Caveat (a mano) + Lora' },
];

/** Los estilos completos de la app. “Clásico” es el de antes, con tipografía y paleta a tu gusto. */
export const APP_STYLES: { id: AppStyle; name: string; note: string; bg: string }[] = [
  { id: 'amanecer', name: 'Amanecer', note: 'Degradado cálido, tarjetas de cristal y anillos de avance', bg: '#FFF4EE' },
  { id: 'bloques', name: 'Bloques', note: 'Bloques de color, números grandes y menú flotante abajo', bg: '#F6F2EA' },
  { id: 'noche', name: 'Noche', note: 'Oscuro y elegante, con brillos rosa y lila', bg: '#17131F' },
  { id: 'clasico', name: 'Clásico', note: 'El de antes, con tu tipografía y paleta', bg: '#FFFAF7' },
];

export function applyAppearance(a: Appearance, mirror = false): void {
  const el = document.documentElement;
  el.dataset.style = a.style;
  el.dataset.palette = a.palette;
  el.dataset.font = a.font;
  el.dataset.radius = a.radius;
  const bg = a.style !== 'clasico' ? APP_STYLES.find((s) => s.id === a.style)!.bg : (PALETTES.find((p) => p.id === a.palette)?.bg ?? '#FAF9F6');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  if (mirror) {
    try {
      localStorage.setItem(APPEARANCE_MIRROR_KEY, JSON.stringify(a));
    } catch {
      /* opcional */
    }
  }
}

/** Atajo: el estilo diario completo (letra a mano, papel y tinta, esquinas suaves). */
export const DIARY_APPEARANCE: Appearance = { style: 'clasico', font: 'diary', palette: 'paper', radius: 'soft' };

export function sameAppearance(a: Appearance, b: Appearance): boolean {
  return a.style === b.style && a.font === b.font && a.palette === b.palette && a.radius === b.radius;
}

export { DEFAULT_APPEARANCE };

let previewing = false;
/** Mientras la sección Apariencia muestra una vista previa, la app no la sobrescribe. */
export function setPreviewing(v: boolean) {
  previewing = v;
}
export function isPreviewing() {
  return previewing;
}
