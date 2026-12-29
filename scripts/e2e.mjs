// Pruebas de extremo a extremo sobre la versión de producción (vite preview).
// Uso: npm run build && npx vite preview --port 4173 &  luego  npm run test:e2e
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const OUT = 'test-results';
/** El botón + visible según el estilo (riel en Amanecer, barra en Bloques, flotante en Noche y Clásico). */
const ADD_BTN = '.sidebar-add:visible, .bn-add:visible, .fab:visible';
mkdirSync(OUT, { recursive: true });

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1180, height: 820 },
  hasTouch: true,
  locale: 'es-MX',
  timezoneId: 'America/Mexico_City',
  acceptDownloads: true,
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

const addTask = async (title, opts = {}) => {
  await page.locator(ADD_BTN).first().click();
  await page.fill('.qa-input', title);
  if (opts.today) await page.click('.qa-chips >> text=Hoy');
  if (opts.tomorrow) await page.click('.qa-chips >> text=Mañana');
  await page.click('.quick-add button[type=submit]');
  await page.waitForSelector('dialog.quick-add:not([open])', { state: 'attached' });
};
const rowCount = () => page.locator('.main .task-row').count();
/** Cierra el registro de cierre (2.0) si aparece tras completar. */
const skipClosure = async () => {
  const d = page.locator('dialog.closure-modal[open]');
  if (await d.isVisible().catch(() => false)) await d.locator('button:has-text("Omitir por ahora")').click();
  await page.waitForTimeout(150);
};
const check = async (sel) => {
  await page.click(sel);
  await page.waitForTimeout(300);
  await skipClosure();
};

await page.goto(BASE);
await page.waitForSelector('.hero');

// --- PWA ---
const manifestHref = await page.getAttribute('link[rel=manifest]', 'href');
ok(!!manifestHref, 'manifest enlazado en index.html');
ok((await page.getAttribute('link[rel=apple-touch-icon]', 'href'))?.includes('apple-touch-icon.png'), 'apple-touch-icon presente');
ok((await page.getAttribute('meta[name=apple-mobile-web-app-capable]', 'content')) === 'yes', 'meta apple-mobile-web-app-capable');
const swReady = await page.evaluate(async () => {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))]);
  return !!reg;
});
ok(swReady, 'service worker registrado y activo');

// --- Categorías iniciales ---
await page.goto(BASE + '#/settings');
await page.waitForSelector('.manage-list');
const cats = await page.locator('.manage-name').allTextContents();
ok(cats.join('|') === 'Personal|Salud y entrenamiento|Estudios y aprendizaje|Finanzas|Proyectos personales|Trabajo', 'áreas de vida iniciales (el trabajo es un área más)');
ok((await page.locator('.area-badge').first().innerText()) === '', 'las áreas se distinguen por color, sin emoji');

// --- Crear tareas ---
await page.goto(BASE + '#/inbox');
await addTask('Revisar presupuesto mensual');
await addTask('Llamar a mamá');
await addTask('Comprar flores para la mesa');
ok((await rowCount()) === 3, 'captura rápida crea tareas en Inbox');

// Validación: título vacío
await page.locator(ADD_BTN).first().click();
await page.click('.quick-add button[type=submit]');
ok(await page.locator('.quick-add .field-error').isVisible(), 'título vacío muestra error');
await page.keyboard.press('Escape');

await page.goto(BASE + '#/today');
await addTask('Preparar presentación del jueves'); // en Hoy, "Hoy" viene activado por defecto
await addTask('Pagar tarjeta');
ok((await rowCount()) === 2, 'tareas marcadas para hoy aparecen en Hoy');

// --- Persistencia tras recargar ---
await page.reload();
await page.waitForSelector('.task-row');
ok((await rowCount()) === 2, 'las tareas persisten tras recargar');

// --- Editar en el panel de detalle ---
await page.click('text=Pagar tarjeta');
await page.waitForSelector('.detail.is-open');
await page.click('.detail .seg:has-text("Alta")');
await page.fill('.detail .add-sub input', 'Revisar estado de cuenta');
await page.keyboard.press('Enter');
await page.fill('.detail textarea.notes', 'Fecha límite <script>alert(1)</script> el día 5');
await page.locator('.detail select').filter({ has: page.locator('option:has-text("Sin área")') }).selectOption({ label: 'Finanzas' });
await page.fill('.detail .tag-input', 'casa');
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/e2e-detail.png` });
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const meta = await page.locator('.task-row:has-text("Pagar tarjeta")').innerText();
ok(meta.includes('Finanzas') && meta.includes('#casa') && meta.includes('0/1'), 'detalle guarda categoría, etiqueta y subtarea');
ok((await page.locator('.task-row:has-text("Pagar tarjeta") .prio-3').count()) === 1, 'prioridad alta visible');

// --- Completar y deshacer ---
await check('.task-row:has-text("Llamar") .check, .task-row:has-text("Preparar") .check');
ok((await rowCount()) === 1, 'completar retira la tarea de Hoy');
await page.click('.toast-action');
await page.waitForTimeout(300);
ok((await rowCount()) === 2, 'deshacer reabre la tarea');
await check('.task-row:has-text("Preparar") .check');
await page.goto(BASE + '#/completed');
await page.waitForSelector('.task-row');
ok((await page.locator('.task-row.is-done').count()) === 1, 'aparece en Completadas');

// --- Recurrencia ---
await page.goto(BASE + '#/today');
await page.click('text=Pagar tarjeta');
await page.waitForSelector('.detail.is-open');
await page.click('.detail [data-panel="repeat"] summary');
await page.locator('.detail select').filter({ has: page.locator('option[value=monthly]') }).selectOption('monthly');
await page.waitForTimeout(400);
// Regla 2.0: no se puede cerrar con subtareas pendientes
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.click('.task-row:has-text("Pagar tarjeta") .check');
await page.waitForSelector('dialog[open]:has-text("Queda 1 subtarea")');
await page.click('dialog[open] button:has-text("Todavía no")');
await page.waitForTimeout(200);
ok((await page.locator('.task-row:has-text("Pagar tarjeta").is-done').count()) === 0, 'con subtareas pendientes pregunta antes de completar');
await page.click('text=Pagar tarjeta');
await page.waitForSelector('.detail.is-open');
await page.click('.detail .subtask .check');
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await check('.task-row:has-text("Pagar tarjeta") .check');
const counts = await page.evaluate(async () => {
  const req = indexedDB.open('the-daily-edit');
  const db = await new Promise((r) => (req.onsuccess = () => r(req.result)));
  const all = await new Promise((r) => {
    const q = db.transaction('tasks').objectStore('tasks').getAll();
    q.onsuccess = () => r(q.result);
  });
  db.close();
  return all.filter((t) => t.title === 'Pagar tarjeta').map((t) => ({ status: t.status, due: t.dueDate, subs: t.subtasks.map((s) => s.done) }));
});
ok(counts.length === 2 && counts.some((c) => c.status === 'completed') && counts.some((c) => c.status === 'open'), 'recurrencia: conserva la completada y crea la siguiente');
await page.reload();
await page.waitForSelector('.main');
const after = await page.evaluate(async () => {
  const req = indexedDB.open('the-daily-edit');
  const db = await new Promise((r) => (req.onsuccess = () => r(req.result)));
  const n = await new Promise((r) => {
    const q = db.transaction('tasks').objectStore('tasks').count();
    q.onsuccess = () => r(q.result);
  });
  db.close();
  return n;
});
ok(after === 6, 'reiniciar la app no duplica ocurrencias');

// --- Proyectos ---
await page.goto(BASE + '#/projects');
await page.click('text=Nuevo proyecto');
await page.fill('.modal input[placeholder^="Ej."]', 'Renovar el estudio');
await page.click('.modal button[type=submit]');
await page.waitForSelector('.project-progress');
await addTask('Elegir pintura');
await addTask('Comprar lámpara');
await check('.task-row:has-text("Elegir pintura") .check');
const pct = await page.locator('.project-progress .muted').innerText();
ok(pct.startsWith('50%'), `avance del proyecto calculado (${pct})`);
await page.screenshot({ path: `${OUT}/e2e-project.png` });

// --- Eliminar con deshacer ---
await page.goto(BASE + '#/inbox');
await page.waitForSelector('.task-row');
const inboxBefore = await rowCount();
await page.click('text=Comprar flores');
await page.click('.detail [aria-label="Más acciones"]');
await page.click('.menu-item:has-text("Eliminar")');
await page.waitForTimeout(300);
ok((await rowCount()) === inboxBefore - 1, `eliminar tarea (${inboxBefore} → ${await rowCount()})`);
await page.click('.toast:has-text("Tarea eliminada") .toast-action');
await page.waitForTimeout(300);
ok((await rowCount()) === inboxBefore, 'deshacer eliminación');

// --- Búsqueda (sin acentos) ---
await page.goto(BASE + '#/search');
await page.fill('#global-search', 'lampara');
await page.waitForTimeout(200);
ok((await rowCount()) === 1, 'búsqueda insensible a acentos');

// --- Exportar ---
await page.goto(BASE + '#/settings');
const [download] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exportar mis datos")')]);
const name = download.suggestedFilename();
ok(/^the-daily-edit-backup-\d{4}-\d{2}-\d{2}\.json$/.test(name), `nombre del respaldo: ${name}`);
const path = `${OUT}/${name}`;
await download.saveAs(path);
const backup = JSON.parse(readFileSync(path, 'utf8'));
ok(backup.format === 'the-daily-edit-backup' && backup.formatVersion === 6 && backup.data.tasks.length === 8, `respaldo contiene versión y todas las tareas (${backup.data.tasks.length})`);
ok(backup.data.projects.length === 1 && backup.data.categories.length === 6 && backup.data.tags.length === 1, 'respaldo contiene proyectos, categorías y etiquetas');

// --- Borrar datos, importar (reemplazo) ---
await page.evaluate(async () => {
  const req = indexedDB.open('the-daily-edit');
  const db = await new Promise((r) => (req.onsuccess = () => r(req.result)));
  await new Promise((r) => {
    const tx = db.transaction(['tasks', 'projects'], 'readwrite');
    tx.objectStore('tasks').clear();
    tx.objectStore('projects').clear();
    tx.oncomplete = r;
  });
  db.close();
});
await page.reload();
await page.waitForSelector('.page-settings');
await page.setInputFiles('input[type=file]', path);
await page.waitForSelector('.preview-grid');
await page.screenshot({ path: `${OUT}/e2e-import.png` });
await page.click('.choice:has-text("Reemplazar")');
ok(await page.locator('button:has-text("Reemplazar mis datos")').isDisabled(), 'reemplazo exige confirmación explícita');
await page.check('.check-line input');
await page.click('button:has-text("Reemplazar mis datos")');
await page.waitForTimeout(500);
await page.goto(BASE + '#/inbox');
await page.waitForSelector('.task-row');
ok((await rowCount()) === inboxBefore, 'importación restaura las tareas');
await page.goto(BASE + '#/projects');
ok((await page.locator('.project-card').count()) === 1, 'importación restaura proyectos y relaciones');

// --- Importación inválida ---
await page.goto(BASE + '#/settings');
await page.setInputFiles('input[type=file]', { name: 'malo.json', mimeType: 'application/json', buffer: Buffer.from('{"hola":1}') });
ok(await page.locator('.notice-error:has-text("no es un respaldo")').waitFor({ timeout: 5000 }).then(() => true, () => false), 'archivo inválido muestra error claro');

// --- XSS: las notas se muestran como texto ---
ok(!errors.some((e) => e.includes('alert')), 'sin inyección de contenido');

// --- Sin conexión ---
await ctx.setOffline(true);
await page.goto(BASE + '#/today');
await page.reload();
await page.waitForSelector('.page', { timeout: 10000 });
ok(await page.locator('.banner-offline').isVisible(), 'la app abre sin conexión y lo indica');
await addTask('Tarea creada sin conexión');
ok((await page.locator('.task-row:has-text("sin conexión")').count()) === 1, 'crear tareas sin conexión');
await page.reload();
await page.waitForSelector('.task-row');
ok((await page.locator('.task-row:has-text("sin conexión")').count()) === 1, 'persisten tras recargar sin conexión');
await page.screenshot({ path: `${OUT}/e2e-offline.png` });
await ctx.setOffline(false);

// --- Atajos de teclado ---
await page.goto(BASE + '#/inbox');
await page.waitForSelector('.page');
await page.locator('body').click({ position: { x: 600, y: 700 } });
await page.keyboard.press('n');
ok(await page.locator('dialog.quick-add[open]').isVisible(), 'atajo N abre captura rápida');
await page.keyboard.press('Escape');
await page.keyboard.press('/');
await page.waitForTimeout(200);
ok(page.url().endsWith('#/search'), 'atajo / abre búsqueda');


// =================== The Daily Edit 3.0 ===================
// --- Apariencia: nueva paleta alegre por defecto, vista previa, cancelar, guardar ---
await page.goto(BASE + '#/settings');
await page.waitForSelector('#apariencia');
ok((await page.evaluate(() => document.documentElement.dataset.palette)) === 'sorbet', 'paleta alegre “Sorbete” por defecto');
ok((await page.evaluate(() => document.documentElement.dataset.style)) === 'amanecer', '4.0: estilo Amanecer por defecto');
ok((await page.locator('#apariencia .ap-option:has-text("Rose & Cream")').count()) === 0, '4.0: la paleta solo se elige en el estilo Clásico');
await page.click('#apariencia .style-option:has-text("Clásico")');
await page.click('#apariencia .ap-option:has-text("Rose & Cream")');
ok((await page.evaluate(() => document.documentElement.dataset.palette)) === 'rose', 'apariencia: vista previa inmediata');
await page.click('#apariencia button:has-text("Cancelar cambios")');
ok((await page.evaluate(() => document.documentElement.dataset.palette)) === 'sorbet', 'apariencia: cancelar revierte');
await page.click('#apariencia .style-option:has-text("Clásico")');
await page.click('#apariencia .ap-option:has-text("Sage & Linen")');
await page.click('#apariencia .ap-option:has-text("Editorial")');
await page.click('#apariencia button:has-text("Guardar apariencia")');
await page.waitForFunction(() => (localStorage.getItem('tde-appearance') || '').includes('sage'), null, { timeout: 5000 });
await page.reload({ waitUntil: 'domcontentloaded' });
const early = await page.evaluate(() => [document.documentElement.dataset.palette, document.documentElement.dataset.font].join('|'));
const earlyStyle = await page.evaluate(() => document.documentElement.dataset.style);
ok(early === 'sage|editorial' && earlyStyle === 'clasico', `apariencia persiste sin destello (${early}|${earlyStyle})`);
await page.waitForSelector('#apariencia');
await page.click('#apariencia button:has-text("Restablecer diseño original")');
await page.click('#apariencia button:has-text("Guardar apariencia")');
await page.waitForTimeout(300);
ok((await page.evaluate(() => document.documentElement.dataset.palette)) === 'sorbet' && (await page.evaluate(() => document.documentElement.dataset.style)) === 'amanecer', 'restablecer diseño original');

// --- 4.0: cambiar de estilo cuando quieras, desde el menú ---
await page.goto(BASE + '#/dashboard');
await page.waitForSelector('.dash-pulse');
ok((await page.locator('.dash-pulse .ring').count()) === 3, '4.0: Mi día muestra tres anillos de avance');
for (const [name, id] of [['Noche', 'noche'], ['Bloques', 'bloques'], ['Amanecer', 'amanecer']]) {
  await page.locator('.style-btn:visible').first().click();
  await page.click(`.modal .style-option:has-text("${name}")`);
  await page.waitForFunction((id) => (localStorage.getItem('tde-appearance') || '').includes(id), id, { timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if (id === 'noche') {
    ok(await page.locator('.top-pill').isVisible(), '4.0: Noche usa el menú de píldora arriba');
    await page.reload({ waitUntil: 'domcontentloaded' });
    ok((await page.evaluate(() => document.documentElement.dataset.style)) === 'noche', '4.0: el estilo elegido se conserva al recargar');
    await page.waitForSelector('.dash-pulse');
  }
  if (id === 'bloques') {
    ok((await page.locator('.bottom-nav').isVisible()) && (await page.locator('.bn-add').isVisible()) && !(await page.locator('.sidebar').isVisible()), '4.0: Bloques usa la barra flotante abajo');
    await page.goto(BASE + '#/today');
    await page.waitForSelector('.page');
    await page.click('.bn-add');
    await page.waitForSelector('dialog.quick-add[open]');
    await page.waitForTimeout(150);
    ok(await page.locator('.quick-add .toggle-chip.is-on:has-text("Hoy")').count() >= 1, '4.0: el + de la barra respeta el contexto (Hoy)');
    await page.keyboard.press('Escape');
    await page.goto(BASE + '#/dashboard');
    await page.waitForSelector('.dash-pulse');
  }
}
ok(await page.locator('.sidebar').isVisible(), '4.0: de vuelta en Amanecer con su riel de íconos');
await page.goto(BASE + '#/settings');
await page.waitForSelector('#apariencia');
ok((await page.locator('text=Campos personalizados').count()) === 0 && (await page.locator('text=Seguimiento y cierre').count()) === 0, 'sin secciones de “rigor” en Configuración');

// --- Nueva área con emoji ---
await page.click('button:has-text("Nueva área")');
await page.fill('.modal input[maxlength="120"]', 'Mascotas');
await page.click('.modal button[type=submit]');
await page.waitForTimeout(300);
ok((await page.locator('.manage-item:has-text("Mascotas")').count()) === 1, 'crear un área');

// --- Tarea con área desde la captura rápida, subtareas y documento ---
await page.goto(BASE + '#/today');
await page.waitForSelector('.page');
await page.locator(ADD_BTN).first().click();
await page.fill('.qa-input', 'Bañar a Luna');
await page.click('.quick-add .area-chip:has-text("Mascotas")');
await page.click('.quick-add button[type=submit]');
await page.waitForTimeout(300);
ok((await page.locator('.task-row:has-text("Bañar a Luna") .tag-cat:has-text("Mascotas")').count()) === 1, 'la captura rápida asigna el área con un toque');
ok((await page.locator('.group-toggle:has-text("Mascotas")').count()) === 1, 'Hoy agrupado por área');
await page.click('text=Bañar a Luna');
await page.waitForSelector('.detail.is-open');
ok((await page.locator('.detail:has-text("Folio")').count()) === 0 && (await page.locator('.detail:has-text("Responsable")').count()) === 0, 'detalle sin folio ni responsable');
await page.click('.detail .detail-expand');
ok(await page.locator('.detail.is-expanded').isVisible(), 'el panel se expande');
for (const sub of ['Preparar toalla', 'Champú']) {
  await page.fill('.detail .add-sub input[aria-label="Nueva subtarea"]', sub);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
}
await page.setInputFiles('.detail input[type=file]', { name: 'Cuidados.txt', mimeType: 'text/plain', buffer: Buffer.from('Cuidados de Luna\nBañarla cada tres semanas con champú suave y secarla bien. Revisar orejas y uñas después del baño.') });
await page.waitForFunction(() => document.querySelector('.att-desc')?.value?.length > 20, null, { timeout: 8000 }).catch(() => null);
ok(/Bañarla cada tres semanas/.test(await page.locator('.att-desc').inputValue()), 'documento adjunto con extracto automático');
await page.click('.detail-top-actions button:has-text("Completar")');
await page.waitForSelector('dialog[open]:has-text("Quedan 2 subtareas")');
await page.click('dialog[open] button:has-text("Completar todo")');
await page.waitForTimeout(400);
ok((await page.locator('.detail .subtask.is-done').count()) === 2, '“Completar todo” marca también las subtareas');
ok((await page.locator('dialog.closure-modal').count()) === 0, 'ya no aparece el registro de cierre');
ok(await page.locator('.toast-msg').first().isVisible(), 'mensaje de ánimo al completar');
await page.click('.detail .detail-expand');
await page.keyboard.press('Escape');

// --- Hábitos ---
await page.goto(BASE + '#/habits');
await page.waitForSelector('.page');
await page.click('button:has-text("Tomar 8 vasos de agua")');
await page.click('.modal button:has-text("Crear hábito")');
await page.waitForTimeout(300);
await page.click('button:has-text("Nuevo hábito")');
await page.fill('.modal input[placeholder="Ej. Leer 10 minutos"]', 'Leer 10 minutos');
await page.click('.modal .emoji-opt[aria-label="📚"]');
await page.click('.modal button:has-text("Crear hábito")');
await page.waitForTimeout(300);
ok((await page.locator('.habit-card').count()) === 2, 'crear hábitos (también desde sugerencias)');
await page.click('.habit-today-item:has-text("agua") .habit-check');
await page.waitForTimeout(300);
ok((await page.locator('.habit-today-item:has-text("agua") .habit-check.is-done').count()) === 1, 'marcar un hábito de hoy');
await page.click('.habit-today-item:has-text("Leer") .habit-check');
await page.waitForTimeout(500);
ok(await page.locator('.toast:has-text("Todos tus hábitos de hoy")').isVisible(), 'celebración al cumplir todos los hábitos del día');
ok((await page.locator('.habit-card:has-text("agua") .habit-stats strong').first().innerText()) === '1', 'la racha empieza al cumplirlo');
ok(await page.locator('.habit-card:has-text("agua") .hw-day').nth(5).isDisabled(), 'no se marcan días anteriores a la creación del hábito');
await page.click('.habit-today-item:has-text("Leer") .habit-check');
await page.waitForTimeout(200);
await page.click('.habit-today-item:has-text("Leer") .habit-check');
await page.waitForTimeout(200);
ok((await page.locator('.habit-card:has-text("Leer") .hw-day.is-done').count()) === 1, 'marcar dos veces no duplica');
await page.screenshot({ path: `${OUT}/v3-habits-e2e.png` });

// --- Metas ---
await page.goto(BASE + '#/goals');
await page.click('button:has-text("Crear mi primera meta")');
await page.fill('.modal input[placeholder^="Ej. Leer"]', 'Leer 3 libros');
await page.locator('.modal input[inputmode=decimal]').fill('3');
await page.fill('.modal input[placeholder="libros, km, $"]', 'libros');
await page.click('.modal button:has-text("Crear meta")');
await page.waitForTimeout(300);
const card = page.locator('.goal-card:has-text("Leer 3 libros")');
await card.locator('button:has-text("1")').first().click();
await card.locator('button:has-text("1")').first().click();
await page.waitForTimeout(200);
ok((await card.locator('.goal-label').innerText()) === '2 de 3 libros', 'avance de una meta numérica');
await card.locator('button:has-text("1")').first().click();
await page.waitForTimeout(400);
ok(await page.locator('.toast:has-text("Meta lograda")').isVisible(), 'la meta se celebra al alcanzarla');
ok((await page.locator('.goal-card.is-achieved:has-text("Leer 3 libros")').count()) === 1, 'meta pasa a “Logradas”');
await page.click('button:has-text("Nueva meta")');
await page.fill('.modal input[placeholder^="Ej. Leer"]', 'Organizar la casa');
await page.click('.modal .seg:has-text("Con pasos")');
await page.click('.modal button:has-text("Crear meta")');
await page.waitForTimeout(300);
await page.locator('.goal-card:has-text("Organizar la casa") button:has-text("Añadir paso")').click();
await page.fill('.qa-input', 'Ordenar el clóset');
await page.click('.quick-add button[type=submit]');
await page.waitForTimeout(300);
ok((await page.locator('.goal-card:has-text("Organizar la casa") .goal-label').innerText()) === '0 de 1 pasos', 'pasos vinculados a una meta');
await page.screenshot({ path: `${OUT}/v3-goals-e2e.png` });

// --- Diario y Mis logros ---
await page.goto(BASE);
await page.waitForSelector('.journal-card');
await page.click('.journal-card .mood[aria-label="Muy bien"]');
await page.fill('.journal-card input', 'Un paseo al sol');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
ok((await page.locator('.page-dashboard .day-block').count()) === 2 && (await page.locator('.page-dashboard .journal-card').count()) === 1, 'Mi día: hoy, hábitos y ánimo, en orden');
ok((await page.locator('.area-card, .week-card, .fin-glance, .vb-glance').count()) === 0, 'Mi día sin tarjetas de más');
await page.goto(BASE + '#/achievements');
await page.waitForSelector('.win-stats');
ok(Number(await page.locator('.win-goals .win-num').innerText()) >= 1, 'Mis logros cuenta metas logradas');
ok(Number(await page.locator('.win-habits .win-num').innerText()) >= 2, 'Mis logros cuenta hábitos cumplidos');
ok((await page.locator('.mood-day:has-text("😊")').count()) >= 1, 'ánimo registrado en la tira de 30 días');
ok((await page.locator('.gratitude-list:has-text("Un paseo al sol")').count()) === 1, 'gratitud registrada');
ok((await page.locator('.moment-goal').count()) >= 1, 'momentos: meta lograda en la línea de tiempo');
await page.screenshot({ path: `${OUT}/v3-achievements-e2e.png`, fullPage: true });
ok((await page.locator('.my-numbers').innerText()).includes('Hábitos') && (await page.locator('.my-numbers').innerText()).includes('Tu ánimo'), 'Mis logros: tus números (hábitos y ánimo)');
ok((await page.locator('a:has-text("Todo lo que he terminado")').count()) === 1, 'Mis logros enlaza a lo que he terminado');
// --- Toque personal ---
{
  const nav = await page.locator('.sidebar .nav-sections .nav-label').allInnerTexts();
  ok(nav.join('|') === 'Mi día|Pendientes|Yo|Mi dinero', 'menú de cuatro secciones');
  ok((await page.locator('.sidebar-foot').innerText()).includes('Ajustes') && (await page.locator('.sidebar-foot').innerText()).includes('Anotar algo'), 'Ajustes y “Anotar algo” abajo del menú');
  ok((await page.locator('.sidebar .nav-link.is-active .nav-label').innerText()) === 'Yo', 'Mis logros queda dentro de “Yo”');
  ok((await page.locator('.section-tabs .section-tab').allInnerTexts()).map((t) => t.replace(/\d+/g, '').trim()).join('|') === 'Mi año|Hábitos|Metas|Mi visión|Logros|Mi semana', 'pestañas de “Yo”');
  await page.click('.sidebar .nav-link:has-text("Pendientes")');
  await page.waitForSelector('.section-tab.is-active:has-text("Ideas sueltas")');
  await page.click('.section-tab:has-text("Lo que viene")');
  await page.waitForTimeout(300);
  ok(page.url().endsWith('#/upcoming') && (await page.locator('.sidebar .nav-link.is-active .nav-label').innerText()) === 'Pendientes', 'Pendientes: pestañas para moverse');
  await page.goto(BASE + '#/review');
  await page.waitForSelector('h1:has-text("Mi semana")');
  ok((await page.locator('.review-stats').innerText()).includes('😊'), 'Mi semana muestra tu ánimo promedio');
  ok((await page.locator('.review-stats').innerText()).includes('%'), 'Mi semana muestra el % de hábitos');
  ok((await page.locator('text=Proyectos sin actividad').count()) === 0, 'Mi semana sin secciones de oficina');
  ok((await page.locator('.my-numbers').count()) === 1, 'Mi semana con tus números');
  await page.screenshot({ path: `${OUT}/v4-week.png`, fullPage: true });
  await page.goto(BASE);
  await page.waitForSelector('.page-dashboard');
  await page.screenshot({ path: `${OUT}/v4-home.png`, fullPage: true });
  await page.goto(BASE + '#/settings');
  await page.waitForSelector('h1:has-text("Ajustes")');
  ok(!(await page.locator('.tech-details').getAttribute('open') !== null), 'lo técnico queda guardado en “Detalles técnicos”');
}

// --- Excel y respaldos v3 ---
await page.goto(BASE + '#/settings');
const { unzipSync, strFromU8 } = createRequire(import.meta.url)('fflate');
const [xl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exportar a Excel")')]);
const xlPath = `${OUT}/${xl.suggestedFilename()}`;
await xl.saveAs(xlPath);
const xlFiles = unzipSync(readFileSync(xlPath));
const wb = strFromU8(xlFiles['xl/workbook.xml']);
ok(['Tareas', 'Subtareas', 'Metas', 'Hábitos', 'Resumen'].every((n) => wb.includes(`name="${n}"`)), `Excel real con tareas, subtareas, metas y hábitos (${xl.suggestedFilename()})`);
ok(!strFromU8(xlFiles['xl/worksheets/sheet1.xml']).includes('Folio'), 'Excel sin columnas de “rigor”');
const [zipDl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Respaldo completo")')]);
const zipPath = `${OUT}/${zipDl.suggestedFilename()}`;
await zipDl.saveAs(zipPath);
const bk = JSON.parse(strFromU8(unzipSync(readFileSync(zipPath))['backup.json']));
ok(bk.formatVersion === 6 && bk.data.goals.length === 2 && bk.data.habits.length === 2 && bk.data.habitLogs.length >= 2 && bk.data.journal.length === 1, 'respaldo v3 incluye metas, hábitos, registros y diario');
await page.setInputFiles('input[type=file][accept*="zip"]', zipPath);
await page.waitForSelector('.preview-grid');
await page.click('.modal button:has-text("Fusionar e importar")');
await page.waitForTimeout(400);
await page.goto(BASE + '#/habits');
await page.waitForTimeout(300);
ok((await page.locator('.habit-card').count()) === 2, 'fusionar el respaldo no duplica hábitos');

// --- Sin conexión con funciones 3.0 ---
await ctx.setOffline(true);
await page.goto(BASE + '#/goals');
await page.reload();
await page.waitForSelector('.goal-card', { timeout: 10000 });
ok(true, 'Metas abre sin conexión');
await ctx.setOffline(false);


// =================== Menos emojis + Finanzas ===================
{
  await page.goto(BASE);
  await page.waitForSelector('.hero');
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2728}]/u;
  const heroText = await page.locator('.hero').innerText();
  ok(!emojiRe.test(heroText), 'saludo y frase sin emojis');
  ok(!emojiRe.test(await page.locator('.task-list').first().innerText()), 'tareas sin emojis');
}
await page.goto(BASE + '#/finances');
await page.waitForSelector('.page-finance');
const periodLabel = await page.locator('.month-label').innerText();
ok(/–/.test(periodLabel), `periodo de corte a corte (${periodLabel.split('\n')[0]})`);
// Tarjetas y día de corte
await page.click('.page-header button:has-text("Tarjetas")');
await page.click('.modal button:has-text("Nueva tarjeta")');
await page.fill('.modal input[placeholder^="Ej. Classica"]', 'Classica 788');
await page.locator('.modal input[inputmode=numeric]').nth(-2).fill('11');
await page.locator('.modal input[inputmode=numeric]').nth(-1).fill('1');
await page.locator('.modal:has-text("Nueva tarjeta") .money-input input').fill('50,000');
await page.click('.modal:has-text("Nueva tarjeta") button[type=submit]');
await page.waitForTimeout(300);
await page.click('.modal button:has-text("Usar por defecto")');
await page.waitForTimeout(200);
ok((await page.locator('.modal .manage-item:has-text("Classica 788")').innerText()).includes('predeterminada'), 'agregar una tarjeta con corte y pago');
// Ingreso
ok((await page.locator('.modal .manage-item:has-text("Classica 788")').innerText()).includes('límite $50,000.00'), 'la tarjeta guarda su límite de crédito');
await page.click('.modal button:has-text("Listo")');
await page.waitForSelector('.fin-sheet');
ok((await page.locator('.sheet-title').allInnerTexts()).map((t) => t.toLowerCase()).join('|').includes('cargos recurrentes|ingresos|gastos variables|por tarjeta'), 'la hoja del periodo sigue el orden del Excel');
// Ingreso
await page.click('button:has-text("+ Ingreso extra")');
await page.fill('.modal .money-input input', '20,000');
await page.click('.modal .area-chip:has-text("Sueldo")');
ok(await page.locator('.modal [aria-checked=true]:has-text("Ingreso")').count() >= 1, 'ingreso extra abre como ingreso');
await page.click('.modal button[type=submit]');
await page.waitForTimeout(300);
// Gastos (con tarjeta por defecto y “registrar otro”)
await page.click('.page-header button:has-text("Registrar")');
ok(await page.locator('.modal .area-chip[aria-checked=true]:has-text("Classica 788")').waitFor({ timeout: 3000 }).then(() => true, () => false), 'la tarjeta predeterminada se propone al registrar');
await page.fill('.modal .money-input input', '850.50');
await page.click('.modal .area-chip:has-text("Comida")');
await page.fill('.modal input[placeholder^="Ej. Súper"]', 'Súper de la semana');
await page.click('.modal button[type=submit]');
await page.waitForTimeout(300);
// Captura rápida en la fila de la tabla, como en Excel (efectivo, Enter)
ok((await page.locator('.quick-row select[aria-label="Tarjeta"] option:checked').innerText()) === 'Classica 788', 'la fila rápida propone la tarjeta predeterminada');
await page.fill('.quick-row input[aria-label="Monto"]', '0.1');
await page.locator('.quick-row select[aria-label="Categoría"]').selectOption({ label: 'Comida y súper' });
await page.locator('.quick-row select[aria-label="Tarjeta"]').selectOption({ label: 'Efectivo' });
await page.fill('.quick-row input[aria-label="Concepto"]', 'Chicle');
await page.press('.quick-row input[aria-label="Concepto"]', 'Enter');
await page.waitForTimeout(300);
ok((await page.locator('.sheet-var tbody tr:has-text("Chicle")').innerText()).includes('Efectivo'), 'agregar un gasto desde la fila rápida (Enter)');
ok((await page.locator('.quick-row input[aria-label="Monto"]').inputValue()) === '', 'la fila rápida se limpia para el siguiente');
const sumRow = (label) => page.locator(`.sheet-kv tr:has(th:text-is("${label}")) td`).innerText();
ok((await sumRow('Presupuesto (ingresos)')).includes('20,000.00'), 'registrar un ingreso');
ok((await sumRow('Gastos variables')).includes('850.60'), 'gastos variables en centavos exactos ($850.60)');
ok((await page.locator('.sheet-var tfoot').innerText()).includes('850.60'), 'total de la tabla de gastos variables');
// Tocar una fila abre la edición
await page.click('.sheet-var tbody tr:has-text("Chicle")');
ok(await page.locator('.modal:has-text("Editar movimiento")').isVisible(), 'tocar una fila de la hoja la abre para editar');
await page.keyboard.press('Escape');
// Monto inválido
await page.click('.page-header button:has-text("Registrar")');
await page.fill('.modal .money-input input', 'abc');
await page.click('.modal button[type=submit]');
ok(await page.locator('.modal .field-error').isVisible(), 'monto inválido muestra error');
await page.keyboard.press('Escape');
// Estado de cuenta de la tarjeta (corte el 11 dentro del periodo)
const cardRow = () => page.locator('section:has(#sh-cards) tbody tr:has-text("Classica 788")');
ok((await cardRow().innerText()).includes('850.50'), 'por tarjeta: suma solo sus cargos del periodo');
// Saldo de la tarjeta y pago
await cardRow().locator('button:has-text("Capturar saldo")').click();
await page.fill('.modal .money-input input', '3,000');
await page.click('.modal button:has-text("Guardar")');
await page.waitForTimeout(300);
ok((await cardRow().innerText()).includes('3,000.00') && (await cardRow().innerText()).includes('47,000.00'), 'capturar el saldo: muestra saldo y disponible (límite − saldo)');
await cardRow().locator('button[aria-label^="Registrar pago"]').click();
await page.fill('.modal .money-input input', '1000');
await page.click('.modal button:has-text("Guardar")');
await page.waitForTimeout(300);
ok((await cardRow().innerText()).includes('2,000.00') && (await cardRow().innerText()).includes('48,000.00'), 'registrar un pago baja el saldo y sube el disponible');
ok((await page.locator('.pcal-day.has-cut').count()) >= 1, 'el calendario marca los cortes');
await page.locator('.pcal-day.has-cut').first().click();
ok((await page.locator('.pcal-detail').innerText()).includes('Corte Classica 788'), 'tocar un día muestra lo programado');
// Presupuesto
await page.click('button:has-text("Editar presupuesto")');
const comida = page.locator('.cat-edit').filter({ has: page.locator('input[value="Comida y súper"]') });
await comida.locator('.money-input input').fill('1000');
await comida.locator('button:has-text("Guardar")').click();
await page.waitForTimeout(200);
{
  const n0 = await page.locator('.cat-edit').count();
  const otros = page.locator('.cat-edit').last();
  const nm = await otros.locator('input[aria-label="Nombre de la categoría"]').inputValue();
  await otros.locator('button[aria-label^="Eliminar"]').click();
  await page.click('.modal:has(.confirm-text) .btn-danger');
  await page.waitForTimeout(300);
  ok((await page.locator('.cat-edit').count()) === n0 - 1, `eliminar una categoría (${nm})`);
}
await page.click('.modal button:has-text("Listo")');
await page.waitForTimeout(200);
const line = page.locator('section:has(#sh-guide) tbody tr:has-text("Comida y súper")');
ok((await line.getAttribute('class')).includes('is-near') && (await line.innerText()).includes('149.40'), 'guía de gasto: presupuesto, gastado y lo que queda (avisa al 85 %)');
await page.screenshot({ path: `${OUT}/fin-period.png`, fullPage: true });
// Ahorros
await page.click('.fin-tabs [role=tab]:has-text("Ahorros")');
await page.click('button:has-text("Nuevo apartado")');
await page.fill('.modal input[placeholder^="Ej. Fondo"]', 'Viaje a Oaxaca');
await page.locator('.modal .money-input input').fill('10000');
await page.click('.modal button[type=submit]');
await page.waitForTimeout(300);
await page.click('.savings-card:has-text("Viaje a Oaxaca") button:has-text("Aportar")');
await page.fill('.modal .money-input input', '2500');
await page.click('.modal button:has-text("Aportar")');
await page.waitForTimeout(300);
ok((await page.locator('.savings-card:has-text("Viaje a Oaxaca") .savings-balance').innerText()).includes('2,500.00'), 'aportar a un apartado');
await page.click('.savings-card:has-text("Viaje a Oaxaca") button:has-text("Retirar")');
await page.fill('.modal .money-input input', '9000');
await page.click('.modal button:has-text("Retirar")');
ok(await page.locator('.modal .field-error:has-text("más de lo que llevas")').waitFor({ timeout: 3000 }).then(() => true, () => false), 'no permite retirar más de lo ahorrado');
await page.keyboard.press('Escape');
// Fijos y meses
await page.click('.fin-tabs [role=tab]:has-text("Fijos y meses")');
await page.click('section:has-text("Cargos recurrentes") button:has-text("Agregar")');
await page.fill('.modal input[placeholder^="Ej. Spotify"]', 'Internet');
await page.locator('.modal .money-input input').fill('499');
await page.fill('.modal input[inputmode=numeric]', String(Number(new Date().toLocaleString('en-US', { timeZone: 'America/Mexico_City', day: 'numeric' }))));
await page.click('.modal .area-chip:has-text("Classica 788")');
await page.click('.modal button[type=submit]');
await page.waitForTimeout(300);
ok((await page.locator('.fixed-row:has-text("Internet") .fixed-state').innerText()).startsWith('Se cobra hoy'), 'cargo recurrente: se cobra hoy');
await page.click('.fixed-row:has-text("Internet") button:has-text("Registrar cargo")');
await page.waitForTimeout(300);
ok((await page.locator('.fixed-row.is-paid:has-text("Internet")').count()) === 1, 'registrar el cargo recurrente del periodo');
await page.click('section:has-text("Meses sin intereses") button:has-text("Agregar")');
await page.fill('.modal input[placeholder^="Ej. iPhone"]', 'iPhone');
await page.locator('.modal .money-input input').fill('537.33');
await page.locator('.modal input[inputmode=numeric]').first().fill('24');
await page.fill('.modal input[placeholder="0"]', '12');
await page.click('.modal button[type=submit]');
await page.waitForTimeout(300);
ok((await page.locator('.tx-row:has-text("iPhone") .msi-badge').innerText()) === '13 de 24', 'meses sin intereses: “13 de 24” como en tu Excel');
await page.screenshot({ path: `${OUT}/fin-fixed.png` });
// Resumen del periodo
await page.click('.fin-tabs [role=tab]:has-text("Periodo")');
await page.waitForSelector('.fin-sheet');
ok((await page.locator('section:has(#sh-rec) tbody tr:has-text("Internet") .sheet-check.is-on').count()) === 1, 'el cargo recurrente aparece registrado en la hoja');
ok((await page.locator('section:has(#sh-rec) tbody tr:has-text("iPhone")').innerText()).includes('13 de 24'), 'la mensualidad aparece en cargos recurrentes con “13 de 24”');
ok((await sumRow('Gastos fijos')).includes('1,036.33'), 'gastos fijos = recurrentes + mensualidades');
ok((await sumRow('Presupuesto disponible')).includes('18,963.67'), 'presupuesto disponible = presupuesto − gastos fijos');
ok((await sumRow('Ahorro del periodo')).includes('18,113.07'), 'ahorro del periodo = disponible − variables');
ok((await sumRow('Ahorro acumulado')).includes('18,113.07'), 'ahorro acumulado');
ok((await page.locator('.sheet-kv').innerText()).includes('2,500.00'), 'lo apartado aparece en el resumen');
ok((await page.locator('section:has(#sh-msi) tbody tr:has-text("iPhone")').innerText()).includes('5,910.63'), 'concentrado de meses sin intereses con lo que falta por pagar');
// Todo se puede editar desde la hoja
await page.click('section:has(#sh-rec) tbody tr:has-text("Internet") td:nth-child(3)');
ok(await page.locator('.modal:has-text("Editar recurrente")').isVisible(), 'tocar un cargo recurrente lo abre para editar');
await page.keyboard.press('Escape');
await page.click('section:has(#sh-rec) tbody tr:has-text("Internet") .cell-link');
await page.locator('.modal:has-text("Editar movimiento") .money-input input').fill('520');
await page.click('.modal:has-text("Editar movimiento") button[type=submit]');
await page.waitForTimeout(300);
ok((await page.locator('section:has(#sh-rec) tbody tr:has-text("Internet")').innerText()).includes('520.00'), 'cambiar el monto cobrado este periodo sin tocar el recurrente');
await page.click('section:has(#sh-rec) tbody tr:has-text("Internet") .cell-link');
await page.locator('.modal:has-text("Editar movimiento") .money-input input').fill('499');
await page.click('.modal:has-text("Editar movimiento") button[type=submit]');
await page.waitForTimeout(300);
await page.click('section:has(#sh-msi) tbody tr:has-text("iPhone")');
ok(await page.locator('.modal:has-text("Editar compra a meses")').isVisible(), 'tocar una compra a meses la abre para editar');
await page.keyboard.press('Escape');
await page.click('section:has(#sh-cards) tbody tr:has-text("Classica 788") td:nth-child(3)');
ok(await page.locator('.modal:has-text("Editar tarjeta")').isVisible(), 'tocar una tarjeta la abre para editar');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
while (await page.locator('.toast-close').count()) await page.locator('.toast-close').first().click();
await page.setViewportSize({ width: 1180, height: 2200 });
await page.waitForTimeout(300);
await page.locator('.fin-sheet').screenshot({ path: `${OUT}/fin-sheet.png` });
await page.setViewportSize({ width: 390, height: 3600 });
await page.waitForTimeout(300);
await page.locator('.fin-sheet').screenshot({ path: `${OUT}/fin-sheet-phone.png` });
ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'la hoja no desborda la página en teléfono (las tablas se desplazan dentro)');
await page.setViewportSize({ width: 1180, height: 820 });
// Proyección
await page.click('.fin-tabs [role=tab]:has-text("Proyección")');
ok((await page.locator('.proj-table tbody tr').count()) === 6, 'proyección de 6 periodos');
await page.click('.proj-tools .seg:has-text("12 periodos")');
ok((await page.locator('.proj-table tbody tr').count()) === 12, 'proyección de 12 periodos');
ok((await page.locator('.fin-tile:has-text("meses sin intereses") .fin-tile-value').innerText()).includes('5,910.63'), 'deuda restante en meses sin intereses (11 × $537.33)');
await page.screenshot({ path: `${OUT}/fin-projection.png` });
// Movimientos
await page.click('.fin-tabs [role=tab]:has-text("Movimientos")');
ok((await page.locator('.tx-row').count()) === 4, 'lista de movimientos del periodo');
ok((await page.locator('.tx-row:has-text("Súper de la semana")').innerText()).includes('Classica 788'), 'cada gasto muestra su tarjeta');
await page.click('.tx-row:has-text("Súper de la semana")');
await page.click('.modal button:has-text("Eliminar")');
await page.waitForTimeout(200);
ok((await page.locator('.tx-row').count()) === 3, 'eliminar un movimiento');
await page.click('.toast:has-text("Movimiento eliminado") .toast-action');
await page.waitForTimeout(200);
ok((await page.locator('.tx-row').count()) === 4, 'deshacer la eliminación');
await page.click('button[aria-label="Periodo anterior"]');
ok((await page.locator('.tx-row').count()) === 0, 'cambiar de periodo');
await page.click('button:has-text("Periodo actual")');
// Respaldo y Excel con finanzas
await page.goto(BASE + '#/settings');
{
  const { unzipSync, strFromU8 } = createRequire(import.meta.url)('fflate');
  const [xl2] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exportar a Excel")')]);
  const p2 = `${OUT}/fin-${xl2.suggestedFilename()}`;
  await xl2.saveAs(p2);
  const f2 = unzipSync(readFileSync(p2));
  const wb2 = strFromU8(f2['xl/workbook.xml']);
  ok(['Movimientos', 'Ahorros', 'Recurrentes', 'Meses sin intereses', 'Tarjetas'].every((n) => wb2.includes(`name="${n}"`)), 'Excel incluye movimientos, recurrentes, meses sin intereses y tarjetas');
  const [bk2] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exportar mis datos")')]);
  const j = JSON.parse(readFileSync(await bk2.path(), 'utf8'));
  ok(j.formatVersion === 6 && j.data.transactions.length === 4 && j.data.cards.length === 1 && j.data.cards[0].balance === 200000 && j.data.cards[0].creditLimit === 5000000 && j.data.installments.length === 1, 'respaldo v5 incluye tarjetas (con saldo y límite) y meses sin intereses');
}
// Sin conexión
await ctx.setOffline(true);
await page.goto(BASE + '#/finances');
await page.reload();
await page.waitForSelector('.fin-sheet', { timeout: 10000 });
ok(true, 'Finanzas abre sin conexión');
await ctx.setOffline(false);

// =================== Mi año: metas del año, ritmo y avance ===================
{
  await page.setViewportSize({ width: 1180, height: 820 });
  const mxDay = (offset = 0) => new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
  await page.goto(BASE);
  await page.click('.sidebar .nav-link:has-text("Yo")');
  await page.waitForSelector('.page-year');
  ok((await page.locator('.section-tab.is-active').innerText()).startsWith('Mi año'), 'Yo abre en Mi año');
  const yearShown = Number(await page.locator('.year-title').innerText());
  const t0 = mxDay();
  ok(yearShown === Number(t0.slice(0, 4)) + (t0.slice(5, 7) === '12' ? 1 : 0), 'Mi año muestra el año por planear (en diciembre, el siguiente)');
  await page.fill('.year-word-input', 'Calma');
  await page.press('.year-word-input', 'Enter');
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForSelector('.page-year');
  ok((await page.locator('.year-word-input').inputValue()) === 'Calma', 'tu palabra del año se guarda');
  // Las metas que ya tenías (sin fecha) aparecen para pasarlas al año
  ok((await page.locator('.year-others .gw-row:has-text("Organizar la casa")').count()) === 1, 'Mi año muestra tus metas sin fecha');
  await page.click('.year-others button[aria-label="Pasar Organizar la casa a ' + yearShown + '"]');
  await page.waitForTimeout(400);
  ok((await page.locator('.page-year .goal-card:has-text("Organizar la casa")').count()) === 1 && (await page.locator('.year-others').count()) === 0, 'pasar una meta al año con un toque');
  await page.click('.section-head-row button:has-text("Meta para")');
  await page.waitForFunction((y) => document.querySelector('.modal input[type=date]')?.value === `${y}-12-31`, yearShown, { timeout: 3000 }).catch(() => {});
  ok((await page.locator('.modal input[type=date]').first().inputValue()) === `${yearShown}-12-31`, 'una meta del año propone el 31 de diciembre');
  await page.fill('.modal input[placeholder^="Ej. Leer"]', 'Leer 24 libros');
  await page.locator('.modal .field:has-text("Objetivo") input').fill('24');
  await page.fill('.modal input[placeholder="libros, km, $"]', 'libros');
  await page.fill('.modal textarea[placeholder^="Tu motivación"]', 'Porque leer me calma');
  await page.locator('.modal .area-chip:has-text("Leer")').first().click();
  await page.click('.modal button:has-text("Crear meta")');
  await page.waitForTimeout(400);
  const yc = page.locator('.page-year .goal-card:has-text("Leer 24 libros")');
  ok((await yc.count()) === 1, 'la meta aparece en Mi año');
  ok((await yc.locator('.linked-habits').innerText()).includes('Leer'), 'un hábito ligado a la meta se ve en su tarjeta');
  ok((await yc.locator('.pace-chip').count()) === 1, 'la meta muestra su ritmo');
  // Una meta en curso que va atrasada
  await page.goto(BASE + '#/goals');
  await page.click('.page-header button:has-text("Nueva meta")');
  await page.fill('.modal input[placeholder^="Ej. Leer"]', 'Correr 100 km');
  await page.locator('.modal .field:has-text("Objetivo") input').fill('100');
  await page.fill('.modal input[placeholder="libros, km, $"]', 'km');
  await page.locator('.modal input[type=date]').nth(0).fill(mxDay(60));
  await page.locator('.modal input[type=date]').nth(1).fill(mxDay(-60));
  await page.click('.modal button:has-text("Crear meta")');
  await page.waitForTimeout(400);
  const rc = page.locator('.goal-card:has-text("Correr 100 km")');
  await rc.locator('.count-input input').fill('10');
  await rc.locator('.count-input input').press('Enter');
  await page.waitForTimeout(400);
  ok((await rc.locator('.pace-chip').innerText()) === 'Necesita un empujón', 'detecta cuando una meta va atrasada');
  ok((await rc.locator('.goal-need').innerText()).includes('por semana'), 'dice cuánto necesitas por semana para llegar');
  ok((await rc.locator('.pace-mark').count()) === 1, 'la barra marca dónde deberías ir hoy');
  ok((await rc.locator('.coach-hint').innerText()).includes('un porqué'), 'sugiere lo que le falta a la meta');
  await rc.locator('button:has-text("Ver mi avance")').click();
  ok((await rc.locator('.goal-chart .gc-real').count()) === 1 && (await rc.locator('.goal-chart .gc-ideal').count()) === 1, 'gráfica de avance contra el ritmo ideal');
  // Mi día: para tus metas
  await page.goto(BASE);
  await page.waitForSelector('.goal-pulse');
  const row = page.locator('.goal-pulse .gp-row:has-text("Correr 100 km")');
  ok((await row.count()) === 1, 'Mi día muestra las metas que necesitan un empujón');
  ok((await page.locator('.goal-pulse .gp-row').first().innerText()).includes('Correr 100 km'), 'primero la que va atrasada');
  await row.locator('.gp-plus').click();
  await page.waitForTimeout(400);
  ok(await page.locator('.toast:has-text("11 de 100 km")').isVisible(), 'sumar avance desde Mi día');
  // Mi semana: tus metas
  await page.goto(BASE + '#/review');
  await page.waitForSelector('.goal-week');
  ok((await page.locator('.goal-week .gw-row:has-text("Correr 100 km")').innerText()).includes('+11 km esta semana'), 'Mi semana: cuánto avanzó cada meta');
  await page.screenshot({ path: `${OUT}/v7-week.png`, fullPage: true });
  await page.goto(BASE + '#/year');
  await page.waitForSelector('.page-year');
  await page.screenshot({ path: `${OUT}/v7-year.png`, fullPage: true });
}

// =================== Mi visión y estilo diario ===================
{
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(BASE + '#/vision');
  await page.waitForSelector('h1:has-text("Mi visión")');
  ok((await page.locator('.section-tab.is-active').innerText()) === 'Mi visión', 'Mi visión como pestaña de “Yo”');
  await page.click('.page-header button:has-text("Nuevo tablero")');
  await page.fill('.modal input[placeholder^="Ej. Mi 2027"]', 'Mi 2027');
  await page.fill('.modal input[placeholder^="Ej. Calma"]', 'Calma, salud y aventura');
  await page.click('.modal button:has-text("Crear tablero")');
  await page.waitForSelector('h1:has-text("Mi 2027")');
  ok(page.url().includes('#/vision/'), 'crear un tablero abre el tablero');
  // Fotos reales (PNG generados con capturas de pantalla)
  const shot1 = await page.screenshot({ clip: { x: 0, y: 0, width: 640, height: 420 } });
  const shot2 = await page.screenshot({ clip: { x: 300, y: 100, width: 400, height: 500 } });
  await page.setInputFiles('input[type=file][accept="image/*"]', [
    { name: 'playa.png', mimeType: 'image/png', buffer: shot1 },
    { name: 'casa.png', mimeType: 'image/png', buffer: shot2 },
  ]);
  await page.waitForSelector('.toast:has-text("2 fotos agregadas")', { timeout: 10000 });
  ok((await page.locator('.vb-image').count()) === 2, 'agregar dos fotos a la vez');
  ok(await page.locator('.vb-image img').first().evaluate((img) => img.complete && img.naturalWidth > 0), 'las fotos se ven');
  // Frase
  await page.click('.page-header button:has-text("Frase")');
  await page.fill('.modal textarea', 'Lo que siembras con calma, florece.');
  await page.click('.modal .swatch >> nth=2');
  await page.click('.modal button:has-text("Guardar")');
  await page.waitForTimeout(300);
  ok((await page.locator('.vb-quote').innerText()).includes('florece'), 'agregar una frase');
  // Meta
  await page.click('.page-header button:has-text("Meta")');
  await page.click('.modal .seg:has-text("Grande")');
  await page.click('.modal button:has-text("Guardar")');
  await page.waitForTimeout(300);
  ok((await page.locator('.vb-goal.vb-large').count()) === 1 && (await page.locator('.vb-goal .bar, .vb-goal .vb-goal-done').count()) === 1, 'agregar una meta con su avance');
  // Editar foto: pie, mover y quitar con deshacer
  await page.locator('.vb-image .vb-item-btn').first().click();
  await page.fill('.modal input[placeholder^="Ej. Mi viaje"]', 'Mi playa');
  await page.click('.modal button:has-text("Después")');
  await page.click('.modal button:has-text("Guardar")');
  await page.waitForTimeout(300);
  ok((await page.locator('.vb-item').nth(1).innerText()).includes('Mi playa'), 'pie de foto y mover de lugar');
  await page.locator('.vb-quote .vb-item-btn').click();
  await page.click('.modal button:has-text("Quitar")');
  await page.waitForTimeout(200);
  ok((await page.locator('.vb-quote').count()) === 0, 'quitar del tablero');
  await page.click('.toast:has-text("Quitado del tablero") .toast-action');
  await page.waitForTimeout(300);
  ok((await page.locator('.vb-quote').count()) === 1, 'deshacer quitar');
  // Contemplar
  await page.click('.page-header button[aria-label="Más opciones del tablero"]');
  await page.click('[role=menuitem]:has-text("Contemplar")');
  ok(await page.locator('.vb-contemplate').isVisible(), 'modo contemplar en grande');
  await page.screenshot({ path: `${OUT}/v5-contemplate.png` });
  await page.keyboard.press('Escape');
  ok((await page.locator('.vb-contemplate').count()) === 0, 'cerrar contemplar con Escape');
  await page.screenshot({ path: `${OUT}/v5-board.png`, fullPage: true });
  // Lista e Inicio
  await page.click('a.back-link');
  ok((await page.locator('.vb-cover').innerText()).includes('4 elementos'), 'lista de tableros con portada');
  await page.goto(BASE);
  await page.waitForSelector('.page-dashboard');
  ok((await page.locator('a.hero-phrase[href="#/vision"]').count()) === 1, 'Mi día muestra una frase de tu tablero');
  // Respaldo completo con fotos
  await page.goto(BASE + '#/settings');
  const { unzipSync, strFromU8 } = createRequire(import.meta.url)('fflate');
  const [zdl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Respaldo completo")')]);
  const zfiles = unzipSync(readFileSync(await zdl.path()));
  const zb = JSON.parse(strFromU8(zfiles['backup.json']));
  ok(zb.formatVersion === 6 && zb.data.visionBoards.length === 1 && zb.data.visionItems.length === 4 && Object.keys(zfiles).filter((k) => k.startsWith('vision/')).length === 2, 'respaldo completo con tablero y fotos');
  const [xl3] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exportar a Excel")')]);
  ok(strFromU8(unzipSync(readFileSync(await xl3.path()))['xl/workbook.xml']).includes('name="Mi visión"'), 'Excel con hoja «Mi visión»');
  // Estilo diario
  await page.click('.diary-preset');
  await page.click('button:has-text("Guardar apariencia")');
  await page.waitForTimeout(300);
  ok((await page.evaluate(() => [document.documentElement.dataset.font, document.documentElement.dataset.palette].join())) === 'diary,paper', 'estilo diario: letra a mano y papel');
  await page.reload();
  await page.waitForSelector('.page-settings');
  ok((await page.evaluate(() => document.documentElement.dataset.font)) === 'diary', 'el estilo diario se conserva al recargar');
  ok(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 32px Caveat') && [...document.fonts].some((f) => f.family.includes('Caveat') && f.status === 'loaded'); }), 'la letra a mano se carga localmente');
  await page.goto(BASE + '#/vision');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/v5-diary-vision.png` });
  await page.goto(BASE);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/v5-diary-home.png` });
  // Sin conexión
  await ctx.setOffline(true);
  await page.goto(BASE + '#/vision');
  await page.reload();
  await page.waitForSelector('.vb-cover', { timeout: 10000 });
  await page.click('.vb-cover');
  ok(await page.locator('.vb-image img').first().evaluate((img) => new Promise((r) => (img.complete ? r(img.naturalWidth > 0) : img.addEventListener('load', () => r(true))))), 'tableros y fotos sin conexión');
  await ctx.setOffline(false);
}

// --- Responsive ---
for (const [w, h, label] of [
  [1180, 820, 'ipad-horizontal'],
  [820, 1180, 'ipad-vertical'],
  [390, 844, 'telefono'],
]) {
  await page.setViewportSize({ width: w, height: h });
  for (const r of ['dashboard', 'today', 'habits', 'goals', 'year', 'finances', 'vision', 'achievements', 'calendar', 'settings']) {
    await page.goto(BASE + '#/' + r);
    await page.waitForTimeout(350);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth || document.querySelector('.main').scrollWidth > document.querySelector('.main').clientWidth);
    ok(!overflow, `${label} ${r}: sin desplazamiento horizontal`);
    await page.screenshot({ path: `${OUT}/rs-${label}-${r}.png` });
  }
}

ok(errors.length === 0, `sin errores en consola${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
console.log(failures ? `\n${failures} prueba(s) fallaron` : '\nTodas las pruebas pasaron');
process.exit(failures ? 1 : 0);
