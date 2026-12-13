import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Expand, ImagePlus, MoreHorizontal, Plus, Quote, Target, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useData } from '../state/data';
import { routeHref, useFeedback, useUI } from '../state/ui';
import { db } from '../db/db';
import * as vision from '../db/vision';
import { prepareImage } from '../lib/images';
import { goalProgress } from '../domain/personal';
import type { Goal, Task, VisionBoard, VisionItem, VisionItemSize } from '../domain/types';
import { errorMessage } from '../hooks/useTaskActions';
import { EmptyState, Menu, Modal, PageHeader, ProgressBar } from '../components/ui';
import { ColorPicker } from './Projects';

/** Colores suaves para las frases (fondos claros, texto oscuro legible). */
export const QUOTE_COLORS = ['#FFF1F4', '#FFF1E3', '#FFF8D9', '#EAF6EC', '#E6F3F5', '#EAF0FB', '#F3ECFB', '#F6EEE4'];
const SIZE_LABEL: Record<VisionItemSize, string> = { small: 'Chica', medium: 'Mediana', large: 'Grande' };

/** URL temporal de la foto de un elemento (se libera al desmontar). */
export function useVisionImage(id: string | null): string | null {
  const row = useLiveQuery(() => (id ? db.visionImages.get(id) : undefined), [id]);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!row?.blob) {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(row.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [row]);
  return url;
}

export function VisionPage({ boardId }: { boardId: string | null }) {
  const { visionBoards } = useData();
  if (boardId) {
    const board = visionBoards.find((b) => b.id === boardId);
    if (!board) {
      return (
        <div className="page">
          <EmptyState title="Este tablero ya no existe" action={<a className="btn btn-primary" href={routeHref({ name: 'vision' })}>Ver mis tableros</a>} />
        </div>
      );
    }
    return <BoardView board={board} />;
  }
  return <BoardList />;
}

/* ------------------------------------------------------------------ */
/* Lista de tableros                                                    */
/* ------------------------------------------------------------------ */

function BoardList() {
  const { visionBoards, visionItems } = useData();
  const { navigate } = useUI();
  const [editing, setEditing] = useState<VisionBoard | 'new' | null>(null);
  const active = visionBoards.filter((b) => !b.archived);
  const archived = visionBoards.filter((b) => b.archived);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Lo que quiero para mi vida"
        title="Mi visión"
        subtitle="Tableros con las fotos, frases y metas que te inspiran. Míralos seguido para no perder el rumbo."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
            <Plus size={17} aria-hidden="true" /> Nuevo tablero
          </button>
        }
      />
      {active.length === 0 ? (
        <EmptyState
          icon={<ImagePlus size={28} />}
          title="Crea tu primer tablero"
          action={
            <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
              <Plus size={17} aria-hidden="true" /> Crear tablero
            </button>
          }
        >
          Por ejemplo «Mi 2027», «Mi casa soñada» o «Viajes». Agrega fotos de tu iPad, frases que te muevan y tus metas.
        </EmptyState>
      ) : (
        <ul className="vb-list">
          {active.map((b) => (
            <li key={b.id}>
              <BoardCover board={b} items={visionItems.filter((i) => i.boardId === b.id)} onOpen={() => navigate({ name: 'vision', id: b.id })} />
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <details className="vb-archived">
          <summary>Tableros guardados ({archived.length})</summary>
          <ul className="vb-list">
            {archived.map((b) => (
              <li key={b.id}>
                <BoardCover board={b} items={visionItems.filter((i) => i.boardId === b.id)} onOpen={() => navigate({ name: 'vision', id: b.id })} />
              </li>
            ))}
          </ul>
        </details>
      )}
      <BoardForm value={editing} onClose={() => setEditing(null)} onCreated={(b) => navigate({ name: 'vision', id: b.id })} />
    </div>
  );
}

function BoardCover({ board, items, onOpen }: { board: VisionBoard; items: VisionItem[]; onOpen: () => void }) {
  const sorted = [...items].sort((a, b) => a.order - b.order);
  const photos = sorted.filter((i) => i.kind === 'image').slice(0, 4);
  const quote = sorted.find((i) => i.kind === 'quote');
  return (
    <button type="button" className="vb-cover" style={{ '--vb': board.color } as CSSProperties} onClick={onOpen}>
      <span className={`vb-cover-photos n${photos.length}`} aria-hidden="true">
        {photos.map((p) => (
          <CoverPhoto key={p.id} id={p.id} />
        ))}
        {photos.length === 0 && <span className="vb-cover-quote">{quote?.text || board.intention || board.title}</span>}
      </span>
      <span className="vb-cover-text">
        <span className="vb-cover-title">{board.title}</span>
        {board.intention && <span className="vb-cover-intention">{board.intention}</span>}
        <span className="muted small">
          {items.length} {items.length === 1 ? 'elemento' : 'elementos'}
        </span>
      </span>
    </button>
  );
}

function CoverPhoto({ id }: { id: string }) {
  const url = useVisionImage(id);
  return url ? <img src={url} alt="" /> : <span className="vb-ph" />;
}

/* ------------------------------------------------------------------ */
/* Un tablero                                                           */
/* ------------------------------------------------------------------ */

function BoardView({ board }: { board: VisionBoard }) {
  const { visionItems, goals, tasks } = useData();
  const { navigate } = useUI();
  const { toast, confirm } = useFeedback();
  const items = useMemo(() => visionItems.filter((i) => i.boardId === board.id).sort((a, b) => a.order - b.order), [visionItems, board.id]);
  const [editingBoard, setEditingBoard] = useState(false);
  const [editing, setEditing] = useState<VisionItem | { kind: 'quote' | 'goal' } | null>(null);
  const [contemplate, setContemplate] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    let ok = 0;
    for (const f of Array.from(files)) {
      try {
        await vision.addVisionImage(board.id, await prepareImage(f));
        ok++;
      } catch (e) {
        toast({ message: `${f.name}: ${errorMessage(e)}`, tone: 'error' });
      }
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    if (ok) toast({ message: ok === 1 ? 'Foto agregada' : `${ok} fotos agregadas`, tone: 'success' });
  };

  const remove = async () => {
    const ok = await confirm({ title: `Eliminar “${board.title}”`, message: 'Se borran el tablero, sus fotos y frases. Tus metas no se tocan.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    const d = await vision.deleteBoard(board.id);
    navigate({ name: 'vision' });
    if (d) toast({ message: 'Tablero eliminado', action: { label: 'Deshacer', run: () => void vision.restoreBoard(d) } });
  };

  return (
    <div className="page vb-page" style={{ '--vb': board.color } as CSSProperties}>
      <a className="back-link small" href={routeHref({ name: 'vision' })}>
        <ArrowLeft size={14} aria-hidden="true" /> Mis tableros
      </a>
      <PageHeader
        eyebrow="Mi visión"
        title={board.title}
        subtitle={board.intention || undefined}
        actions={
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}>
              <ImagePlus size={17} aria-hidden="true" /> {busy ? 'Guardando…' : 'Fotos'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setEditing({ kind: 'quote' })}>
              <Quote size={16} aria-hidden="true" /> Frase
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setEditing({ kind: 'goal' })}>
              <Target size={16} aria-hidden="true" /> Meta
            </button>
            <Menu
              label="Más opciones del tablero"
              trigger={<MoreHorizontal size={18} />}
              triggerClass="icon-btn icon-btn-bordered"
              items={[
                { label: 'Contemplar en grande', icon: <Expand size={16} />, onSelect: () => setContemplate(true), disabled: items.length === 0 },
                { label: 'Editar tablero', onSelect: () => setEditingBoard(true) },
                { label: board.archived ? 'Volver a mis tableros' : 'Guardar (archivar)', onSelect: () => void vision.saveBoard({ ...board, archived: !board.archived }) },
                'sep',
                { label: 'Eliminar tablero', danger: true, onSelect: () => void remove() },
              ]}
            />
          </div>
        }
      />
      <input ref={fileRef} type="file" accept="image/*" multiple hidden aria-label="Elegir fotos" onChange={(e) => void addPhotos(e.target.files)} />

      {items.length === 0 ? (
        <EmptyState icon={<ImagePlus size={28} />} title="Tu tablero está en blanco">
          Empieza con una foto que te inspire, una frase o una de tus metas. Puedes agregar varias fotos a la vez.
        </EmptyState>
      ) : (
        <Collage items={items} goals={goals} tasks={tasks} onOpen={(i) => setEditing(i)} />
      )}

      <ItemForm boardId={board.id} value={editing} onClose={() => setEditing(null)} />
      <BoardForm value={editingBoard ? board : null} onClose={() => setEditingBoard(false)} />
      {contemplate && <Contemplate board={board} items={items} goals={goals} tasks={tasks} onClose={() => setContemplate(false)} />}
    </div>
  );
}

function Collage({ items, goals, tasks, onOpen, big = false }: { items: VisionItem[]; goals: Goal[]; tasks: Task[]; onOpen?: (i: VisionItem) => void; big?: boolean }) {
  return (
    <ul className={`vb-grid${big ? ' is-big' : ''}`} aria-label="Elementos del tablero">
      {items.map((i, n) => (
        <li key={i.id} className={`vb-item vb-${i.kind} vb-${i.size}`} style={{ '--tilt': `${((n * 37) % 5) - 2}deg`, '--qc': i.color } as CSSProperties}>
          {onOpen ? (
            <button type="button" className="vb-item-btn" onClick={() => onOpen(i)} aria-label={`Editar ${i.kind === 'image' ? 'foto' : i.kind === 'quote' ? 'frase' : 'meta'}${i.text ? `: ${i.text}` : ''}`}>
              <ItemContent item={i} goals={goals} tasks={tasks} />
            </button>
          ) : (
            <div className="vb-item-btn">
              <ItemContent item={i} goals={goals} tasks={tasks} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function ItemContent({ item, goals, tasks }: { item: VisionItem; goals: Goal[]; tasks: Task[] }) {
  const url = useVisionImage(item.kind === 'image' ? item.id : null);
  if (item.kind === 'image') {
    return (
      <span className="vb-photo">
        {url ? <img src={url} alt={item.text || 'Foto del tablero'} /> : <span className="vb-ph" />}
        {item.text && <span className="vb-caption">{item.text}</span>}
      </span>
    );
  }
  if (item.kind === 'quote') return <span className="vb-quote-text">{item.text}</span>;
  const g = goals.find((x) => x.id === item.goalId);
  if (!g) return <span className="vb-goal-missing muted small">Esta meta ya no existe</span>;
  const p = goalProgress(g, tasks);
  return (
    <span className="vb-goal-inner" style={{ '--g': g.color } as CSSProperties}>
      <span className="vb-goal-emoji" aria-hidden="true">
        {g.emoji}
      </span>
      <span className="vb-goal-title">{g.title}</span>
      {g.status === 'achieved' ? <span className="vb-goal-done">¡Lograda!</span> : <ProgressBar value={p.pct / 100} label={`Avance de ${g.title}`} />}
      <span className="muted small">{g.status === 'achieved' ? 'Lo hiciste realidad' : p.label}</span>
    </span>
  );
}

function Contemplate({ board, items, goals, tasks, onClose }: { board: VisionBoard; items: VisionItem[]; goals: Goal[]; tasks: Task[]; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="vb-contemplate" role="dialog" aria-modal="true" aria-label={`Contemplar ${board.title}`} style={{ '--vb': board.color } as CSSProperties}>
      <button type="button" className="icon-btn vb-close" aria-label="Cerrar" onClick={onClose}>
        <X size={22} />
      </button>
      <h2 className="vb-contemplate-title">{board.title}</h2>
      {board.intention && <p className="vb-contemplate-intention">{board.intention}</p>}
      <Collage items={items} goals={goals} tasks={tasks} big />
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Formularios                                                          */
/* ------------------------------------------------------------------ */

function BoardForm({ value, onClose, onCreated }: { value: VisionBoard | 'new' | null; onClose: () => void; onCreated?: (b: VisionBoard) => void }) {
  const { toast } = useFeedback();
  const b = value && value !== 'new' ? value : null;
  const [title, setTitle] = useState('');
  const [intention, setIntention] = useState('');
  const [color, setColor] = useState('#F4A6B8');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!value) return;
    setTitle(b?.title ?? '');
    setIntention(b?.intention ?? '');
    setColor(b?.color ?? '#F4A6B8');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const submit = async () => {
    if (!title.trim()) return setError('Ponle un nombre, por ejemplo «Mi 2027».');
    try {
      const saved = await vision.saveBoard({ ...(b ?? {}), title: title.trim(), intention: intention.trim(), color });
      toast({ message: b ? 'Tablero actualizado' : 'Tablero creado', tone: 'success' });
      onClose();
      if (!b) onCreated?.(saved);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <Modal open={!!value} onClose={onClose} title={b ? 'Editar tablero' : 'Nuevo tablero'} size="sm">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span className="field-label">Nombre</span>
          <input autoFocus value={title} maxLength={120} placeholder="Ej. Mi 2027, Mi casa soñada, Viajes" onChange={(e) => (setTitle(e.target.value), setError(''))} />
        </label>
        <label className="field">
          <span className="field-label">Tu intención o palabra (opcional)</span>
          <input value={intention} maxLength={200} placeholder="Ej. Calma, salud y aventura" onChange={(e) => setIntention(e.target.value)} />
        </label>
        <fieldset className="field">
          <legend className="field-label">Color</legend>
          <ColorPicker value={color} onChange={setColor} />
        </fieldset>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            {b ? 'Guardar' : 'Crear tablero'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ItemForm({ boardId, value, onClose }: { boardId: string; value: VisionItem | { kind: 'quote' | 'goal' } | null; onClose: () => void }) {
  const { goals } = useData();
  const { toast } = useFeedback();
  const item = value && 'id' in value ? value : null;
  const kind = value?.kind ?? 'quote';
  const [text, setText] = useState('');
  const [color, setColor] = useState(QUOTE_COLORS[0]);
  const [size, setSize] = useState<VisionItemSize>('medium');
  const [goalId, setGoalId] = useState('');
  const [error, setError] = useState('');
  const photo = useVisionImage(item?.kind === 'image' ? item.id : null);
  useEffect(() => {
    if (!value) return;
    setText(item?.text ?? '');
    setColor(item?.color ?? QUOTE_COLORS[0]);
    setSize(item?.size ?? 'medium');
    setGoalId(item?.goalId ?? goals.find((g) => g.status !== 'archived')?.id ?? '');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const submit = async () => {
    if (kind === 'quote' && !text.trim()) return setError('Escribe la frase.');
    if (kind === 'goal' && !goalId) return setError('Elige una meta.');
    try {
      await vision.saveVisionItem({ ...(item ?? {}), boardId, kind, text: text.trim(), color, size, goalId: kind === 'goal' ? goalId : null });
      if (!item) toast({ message: kind === 'quote' ? 'Frase agregada' : 'Meta agregada', tone: 'success' });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const remove = async () => {
    if (!item) return;
    const d = await vision.deleteVisionItem(item.id);
    onClose();
    if (d) toast({ message: 'Quitado del tablero', action: { label: 'Deshacer', run: () => void vision.restoreVisionItem(d) } });
  };
  const title = item ? (kind === 'image' ? 'Foto' : kind === 'quote' ? 'Frase' : 'Meta') : kind === 'quote' ? 'Nueva frase' : 'Agregar una meta';

  return (
    <Modal open={!!value} onClose={onClose} title={title} size="sm">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {kind === 'image' && photo && <img className="vb-form-photo" src={photo} alt="" />}
        {kind === 'quote' && (
          <label className="field">
            <span className="field-label">Frase</span>
            <textarea autoFocus rows={3} value={text} maxLength={400} placeholder="Ej. Lo que siembras con calma, florece." onChange={(e) => (setText(e.target.value), setError(''))} />
          </label>
        )}
        {kind === 'image' && (
          <label className="field">
            <span className="field-label">Pie de foto (opcional)</span>
            <input value={text} maxLength={200} placeholder="Ej. Mi viaje a Japón" onChange={(e) => setText(e.target.value)} />
          </label>
        )}
        {kind === 'goal' &&
          (goals.length === 0 ? (
            <p className="muted small">
              Aún no tienes metas. <a href={routeHref({ name: 'goals' })}>Crea una en Metas</a> y luego agrégala aquí.
            </p>
          ) : (
            <label className="field">
              <span className="field-label">Meta</span>
              <select value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.emoji ? `${g.emoji} ` : ''}
                    {g.title}
                    {g.status === 'achieved' ? ' (lograda)' : ''}
                  </option>
                ))}
              </select>
            </label>
          ))}
        {kind === 'quote' && (
          <fieldset className="field">
            <legend className="field-label">Color</legend>
            <div className="swatches" role="radiogroup" aria-label="Color de la frase">
              {QUOTE_COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} className={`swatch${color === c ? ' is-on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />
              ))}
            </div>
          </fieldset>
        )}
        <fieldset className="field">
          <legend className="field-label">Tamaño en el tablero</legend>
          <div className="segmented" role="radiogroup" aria-label="Tamaño">
            {(Object.keys(SIZE_LABEL) as VisionItemSize[]).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={size === s} className={`seg${size === s ? ' is-on' : ''}`} onClick={() => setSize(s)}>
                {SIZE_LABEL[s]}
              </button>
            ))}
          </div>
        </fieldset>
        {item && (
          <div className="row-wrap">
            <span className="field-label">Posición</span>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => void vision.moveVisionItem(item.id, -1)}>
              <ChevronLeft size={15} aria-hidden="true" /> Antes
            </button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => void vision.moveVisionItem(item.id, 1)}>
              Después <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="row-end">
          {item && (
            <button type="button" className="btn btn-ghost text-danger" onClick={() => void remove()}>
              Quitar
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={kind === 'goal' && goals.length === 0}>
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Para el Inicio: una mirada rápida a tu tablero principal. */
export function VisionGlance() {
  const { visionBoards, visionItems } = useData();
  const board = visionBoards.find((b) => !b.archived);
  if (!board) return null;
  const photos = visionItems
    .filter((i) => i.boardId === board.id && i.kind === 'image')
    .sort((a, b) => a.order - b.order)
    .slice(0, 3);
  const quote = visionItems.find((i) => i.boardId === board.id && i.kind === 'quote');
  return (
    <a className="card card-link vb-glance" href={routeHref({ name: 'vision', id: board.id })} style={{ '--vb': board.color } as CSSProperties}>
      <span className="vb-glance-photos" aria-hidden="true">
        {photos.map((p) => (
          <CoverPhoto key={p.id} id={p.id} />
        ))}
      </span>
      <span className="vb-glance-text">
        <span className="vb-glance-title">{board.title}</span>
        {(quote?.text || board.intention) && <span className="vb-glance-quote">{quote?.text || board.intention}</span>}
      </span>
    </a>
  );
}
