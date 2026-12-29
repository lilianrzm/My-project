import { useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { useData } from '../state/data';
import { useFeedback } from '../state/ui';
import * as repo from '../db/repo';
import type { AppStyle } from '../domain/types';
import { APP_STYLES, applyAppearance } from '../theme';
import { errorMessage } from '../hooks/useTaskActions';
import { Modal } from './ui';

/** Miniatura de cada estilo, para elegir de un vistazo. */
export function StylePreview({ id }: { id: AppStyle }) {
  return (
    <span className={`style-thumb style-thumb-${id}`} aria-hidden="true">
      <i className="st-nav" />
      <i className="st-a" />
      <i className="st-b" />
      <i className="st-c" />
    </span>
  );
}

/** Lista de estilos: al tocar uno, se aplica y se guarda al instante. */
export function StylePicker({ value, onPick }: { value: AppStyle; onPick: (s: AppStyle) => void }) {
  return (
    <div className="style-picker" role="radiogroup" aria-label="Estilo de la app">
      {APP_STYLES.map((s) => {
        const on = value === s.id;
        return (
          <button key={s.id} type="button" role="radio" aria-checked={on} className={`style-option${on ? ' is-on' : ''}`} onClick={() => onPick(s.id)}>
            <StylePreview id={s.id} />
            <span className="style-name">
              {s.name}
              {on && <Check size={15} aria-hidden="true" />}
            </span>
            <span className="style-note">{s.note}</span>
          </button>
        );
      })}
    </div>
  );
}

export function useSetStyle() {
  const { settings } = useData();
  const { toast } = useFeedback();
  return async (style: AppStyle) => {
    const next = { ...settings.appearance, style };
    applyAppearance(next, true);
    try {
      await repo.saveSettings({ appearance: next });
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'error' });
    }
  };
}

/** Botón para cambiar de estilo cuando quieras (en el menú de cada estilo). */
export function StyleButton({ className = '', label = 'Estilo' }: { className?: string; label?: string }) {
  const { settings } = useData();
  const setStyle = useSetStyle();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`style-btn ${className}`} onClick={() => setOpen(true)} aria-haspopup="dialog" title="Cambiar estilo">
        <Palette size={18} aria-hidden="true" />
        <span className="style-btn-label">{label}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Elige tu estilo" size="sm">
        <p className="muted small style-hint">Cambia cuando quieras: tus datos no cambian, solo cómo se ve.</p>
        <StylePicker value={settings.appearance.style} onPick={(s) => void setStyle(s)} />
      </Modal>
    </>
  );
}
