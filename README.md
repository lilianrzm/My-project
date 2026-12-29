# The Daily Edit

*A little space for everything that matters.*

Aplicación personal de tareas, proyectos y planificación diaria, diseñada primero para iPad. Funciona sin conexión, se instala en la pantalla de inicio desde Safari y guarda todo **solo en tu dispositivo** (IndexedDB). No usa cuentas, servidores, analítica ni publicidad.

---

## Qué incluye

| Área | Funciones |
|---|---|
| **Dashboard** | Saludo según la hora, fecha en español, progreso del día, pendientes de hoy, captura en línea, próximos vencimientos, proyectos activos, acceso a la revisión semanal |
| **Tareas** | Crear (solo con título), editar, completar, reabrir, eliminar con *deshacer*, duplicar, posponer (mañana / +1 día / próxima semana), reordenar arrastrando o con Alt+↑/↓, prioridad (4 niveles, con barras + texto, no solo color), categoría, proyecto, etiquetas, subtareas, descripción, notas, fecha, hora, “Atender hoy”, recurrencia |
| **Secciones** | Inbox, Hoy (vencidas separadas), Próximamente (Mañana / Esta semana / Próxima semana / Más adelante), Proyectos, Calendario (mes y semana), Completadas (búsqueda, filtros, reabrir), Revisión semanal, Búsqueda global |
| **Proyectos** | Nombre, descripción, color, fecha objetivo, estado (activo, en pausa, completado, archivado), avance %, vista propia. Al eliminar: mover tareas al Inbox o eliminarlas (con confirmación y deshacer) |
| **Categorías** | 6 iniciales editables; crear, renombrar, cambiar color, reordenar, eliminar **reasignando** sus tareas (nunca se borran) |
| **Orden y filtros** | Manual, fecha, prioridad, recientes, título; filtros por prioridad, categoría, etiqueta y proyecto |
| **Respaldos** | Exportar JSON (`the-daily-edit-backup-AAAA-MM-DD.json`), importar con validación, vista previa, fusión o reemplazo, transacción atómica y copia automática del estado previo |
| **PWA** | Manifest, service worker, íconos propios (192, 512, maskable, Apple Touch), modo standalone, aviso de nueva versión, aviso sin conexión |
| **Accesibilidad** | Navegación por teclado, foco visible, etiquetas para VoiceOver, objetivos táctiles ≥ 44 px, contraste AA, `prefers-reduced-motion` |

### Atajos con teclado externo

`N` nueva tarea · `/` o `⌘K` buscar · `⌘S` o `⌘Enter` guardar y cerrar la tarea · `Esc` cerrar · `Alt+↑/↓` mover tarea o subtarea · `G` y luego `H`/`I`/`P`/`C`/`U`/`D`/`B`/`M`/`F`/`A` para ir a Hoy, Inbox, Proyectos, Calendario, Próximamente, Inicio, Hábitos, Metas, Finanzas o Mis logros.

---

## Versión 4.0: tres estilos, cámbialos cuando quieras

Toda la app se renovó y ahora tiene **tres estilos completos** (más el Clásico de antes). Cambias de uno a otro cuando quieras con el botón **Estilo** (ícono de paleta) del menú, o en Ajustes › Apariencia. Tus datos no cambian, solo cómo se ve.

- **Amanecer** (predeterminado): degradado durazno, rosa y lila, tarjetas de cristal, letra elegante y un riel delgado de íconos a la izquierda con el botón + abajo.
- **Bloques**: fondo crema, bloques de color con números grandes y una barra flotante oscura abajo con el + al centro.
- **Noche**: oscuro y elegante, con brillos rosa y lila y el menú en forma de píldora arriba.
- **Clásico**: el diseño de antes, con la tipografía, paleta y esquinas que elijas (incluido el estilo diario).

**Mi día** ahora abre con tres anillos que se llenan al entrar: lo que llevas hoy, tus hábitos y el avance promedio de tus metas. Cada uno te lleva a su pantalla. En iPad, Mi día usa dos columnas (tus pendientes a la izquierda; hábitos, metas y ánimo a la derecha). Las tarjetas aparecen con una entrada suave y los hábitos “saltan” al marcarlos.

En el teléfono, el botón de estilo también está arriba a la derecha de Mi día.

## Versión 3.7.1: tus metas de antes, en Mi año

- **Mi año** ahora muestra “Tus metas que ya tenías”: las que están en camino sin fecha o con fecha de un año anterior. Con **“Pasar a 2027”** (o “Pasar todas”) quedan con fecha del 31 de diciembre y aparecen en tu año. Se puede deshacer.

## Versión 3.7: Mi año, para cumplir tus metas

- **Mi año** (Yo → Mi año, la primera pestaña). En diciembre ya muestra el año siguiente para que lo planees, y con las flechas ves otros años.
  - **Tu palabra del año** y cómo quieres sentirte.
  - **Tus metas del año**, ordenadas por las que más te necesitan, con un resumen: “2 vas a tiempo · 1 necesita un empujón”.
  - **Tu constancia mes a mes**: pasos terminados, avances registrados y hábitos ligados a tus metas.
  - Una guía corta para planear el año (pocas metas, un porqué, medirlas, un hábito, revisarlas cada semana, sin culpa).
- **¿Voy a tiempo?** Cada meta con fecha compara tu avance con el ritmo que necesitas y te dice **cuánto te toca por semana o por mes** para llegar. La barra marca dónde deberías ir hoy, y los primeros días no te juzga.
- **Ver mi avance**: una gráfica de tu avance real contra la línea del ritmo ideal. Las metas de número guardan su historial día a día desde ahora.
- **Hábitos que te acercan**: al crear o editar una meta puedes ligarle hábitos, y la tarjeta muestra cuántos días los hiciste en la semana.
- **Para que se cumpla**: si a una meta le falta un porqué, una forma de medirla, una fecha o un hábito, la tarjeta te lo dice.
- **Mi día** tiene “Para tus metas”: las que necesitan un empujón, con “+1” a la mano o el siguiente paso.
- **Mi semana** tiene “Tus metas esta semana”: cuánto avanzó cada una (“+3 libros esta semana”) y cómo va su ritmo.
- No cambia la estructura de la base de datos. Los datos nuevos (historial, fecha de inicio, hábitos ligados y palabra del año) viajan en tu copia de seguridad.

## Versión 3.6: menos pestañas, más orden

- El menú ahora tiene solo **cuatro secciones**: **Mi día**, **Pendientes**, **Yo** y **Mi dinero**. Abajo quedan Ajustes y “Anotar algo”, y arriba Buscar.
- Las pantallas que antes eran pestañas del menú ahora son **pestañas arriba**, dentro de su sección:
  - Pendientes: Ideas sueltas · Lo que viene · Proyectos · Calendario.
  - Yo: Hábitos · Metas · Mi visión · Logros · Mi semana.
- **Mi día** muestra solo lo de hoy, en una columna: saludo con una frase de tu tablero de visión, tus pendientes de hoy (con “Anotar algo para hoy”), tus hábitos para palomear y cómo te sientes.
- En el teléfono, la barra de abajo tiene las mismas cuatro secciones y “Más” (Buscar y Ajustes).
- No cambia la base de datos ni se mueve ningún dato.

## Versión 3.5: estilo diario y Mi visión

- **Estilo diario** (Ajustes → Apariencia → “Estilo diario”): papel crema con puntitos, tinta sepia, títulos a mano (Caveat) y texto en Lora. Los campos de notas tienen renglones y el diario de la semana lleva cinta adhesiva. Las fuentes vienen con la app, así que funcionan sin internet. Puedes volver a cualquier otra combinación cuando quieras.
- **Mi visión** (en el menú): tableros de visión tipo collage. Cada tablero tiene un nombre y una intención, y puedes agregar:
  - **Fotos**, desde la galería o la cámara. Se reducen para no llenar el iPad y se guardan dentro de la app, no en internet. Se ven como polaroids y pueden llevar un pie de foto.
  - **Frases**, con el color que elijas.
  - **Metas** que ya tienes, con su avance en vivo.
  - Para cada elemento eliges tamaño (chico, mediano o grande) y lo mueves antes o después.
  - “Contemplar en grande” muestra el tablero a pantalla completa.
  - Los tableros se pueden guardar (archivar) o eliminar; eliminar se puede deshacer.
  - Tu tablero más reciente aparece en Inicio.
- **Copia de seguridad**: el **.zip** incluye las fotos de tus tableros. El **.json** guarda todo lo demás, pero no las fotos (te avisa). La exportación a Excel trae una hoja “Mi visión”.
- Base de datos v7: solo agrega tablas y no toca lo que ya tenías. Probado actualizando desde 3.4 con datos.

## Versión 3.4: más tuya, menos de oficina

Cambian palabras y lugares; tus datos y las funciones siguen igual.

- **Menú con nombres personales**:
  - *Inbox* ahora es *Ideas sueltas*.
  - *Próximamente* ahora es *Lo que viene*.
  - *Finanzas* ahora es *Mi dinero*.
  - *Revisión semanal* ahora es *Mi semana*.
  - *Configuración* ahora es *Ajustes*.
  - El botón *Nueva tarea* ahora dice *Anotar algo*.
  - *Completadas* sale del menú: lo encuentras en *Mis logros → Todo lo que he terminado*.
- **Mi semana** deja de sonar a junta de trabajo. Arriba ves tus números: cosas terminadas, % de hábitos cumplidos, ánimo promedio y días seguidos. Abajo están lo que lograste, *Tus números de la semana*, lo que se quedó pendiente (sin culpas), lo que viene, lo importante para la próxima semana y tu diario del día. Se quitó «Proyectos sin actividad».
- **Tus números**, en *Mis logros* (por semana, mes o año) y en *Mi semana*. Solo aparece lo que tiene datos:
  - **A tiempo**: de lo que tenía fecha, el % que terminaste en o antes de ese día.
  - **De anotarlo a terminarlo**: días promedio entre que lo anotas y lo terminas.
  - **Tu día con más avance**: el día de la semana en que más terminas cosas. Requiere al menos 3.
  - **Hábitos**: veces cumplidas ÷ días en que tocaban.
  - **Tu hábito más constante**: el de mejor %, con al menos 2 días programados.
  - **Tu ánimo**: el promedio del 1 al 5 y cuántos días lo registraste.
- **Inicio** tiene la tarjeta *Tu semana*, con tres números. Si no has puesto tu nombre, te pregunta «¿Cómo quieres que te llame?».
- **Ajustes** usa textos más cercanos. Lo técnico (almacenamiento, instalación, atajos y versión) queda guardado en *Detalles técnicos*.
- El Excel conserva todas sus hojas y cifras; el resumen ahora se titula «Mi resumen».

## Versión 3.3: hoja del periodo como tu Excel y saldos de tarjetas

**Finanzas → Periodo** ahora es una hoja con el mismo orden que tu Excel:

1. **Mini calendarios** de los dos meses del periodo y el **Resumen del periodo**:
   - Presupuesto (ingresos, incluidos los por recibir)
   - Gastos fijos (recurrentes + mensualidades)
   - Presupuesto disponible = presupuesto − gastos fijos
   - Gastos variables
   - **Ahorro del periodo** = disponible − variables
   - **Ahorro acumulado**: la suma del ahorro de todos tus periodos
2. **Cargos recurrentes** (Día · Monto · Concepto · TDC) con su casilla para registrarlos, y las mensualidades a meses con «13 de 24». Al lado, **Ingresos**, con la casilla para marcarlos como recibidos.
3. **Gastos variables** (Día · Monto · Categoría · Concepto · TDC) con una **fila de captura rápida** al final, como escribir en la siguiente fila del Excel. Enter la guarda, y tocar una fila la abre para editarla o eliminarla.
4. **Por tarjeta**: lo cargado en el periodo, el corte, cuándo se paga, el **saldo actual** y el **disponible**.
5. **Meses sin intereses** (concentrado con lo que falta por pagar) y **Guía de gasto** (Presupuesto · Gastado · Queda).

En teléfono, las tablas se desplazan de lado dentro de su recuadro.

**Todo se edita desde la hoja.** Toca cualquier fila para modificarla o eliminarla:
- Un cargo o ingreso fijo abre el recurrente.
- El monto subrayado es lo cobrado o recibido en este periodo: lo puedes cambiar solo para este periodo.
- Una compra a meses, una tarjeta o un gasto abren su formulario.
- Una fila de la guía de gasto abre los presupuestos.

Abajo de cada tabla hay botones para agregar (+ Cargo, + Meses sin intereses, + Ingreso fijo, + Ingreso extra). Las categorías de finanzas ahora también se pueden eliminar; sus movimientos se conservan sin categoría.

**Saldos de tarjetas.** En cada tarjeta puedes indicar su **límite de crédito**.
- **Capturar saldo**: escribe lo que debes según tu banco. Desde esa fecha, los gastos que registres con la tarjeta se van sumando al saldo estimado.
- **Pago**: baja el saldo. No cuenta como gasto, porque tus compras ya se contaron al registrarlas.
- **Disponible** = límite − saldo estimado.

Estos datos también aparecen en *Tarjetas* y en la hoja «Tarjetas» del Excel.

Base de datos v6: a cada tarjeta se le agregan límite, saldo y fecha del saldo. No se borra nada.

## Versión 3.2: Finanzas por periodo de corte, tarjetas y proyección

Pensado para quien paga casi todo con tarjeta (basado en el control en Excel “Junio–Julio”, “Julio–Agosto”…):

- **Periodos de corte a corte**: tus finanzas se organizan del día de corte de tu tarjeta principal a la víspera del siguiente (p. ej. corte el 11 → “Noviembre–Diciembre” = 11 nov – 10 dic). El día se cambia en *Tarjetas* (1 = meses calendario).
- **Tarjetas**: nombre (p. ej. “Classica 788”, “AMEX”), color, día de corte y día límite de pago, y una tarjeta predeterminada que se propone al registrar. Cada gasto, cargo recurrente o compra a meses se asocia a una tarjeta o a “Efectivo o débito”.
- **Periodo**: ingresos (más los ingresos fijos por recibir), cargos fijos, meses sin intereses, gastos variables, lo apartado y **te queda** (ahorro del periodo).
  - **Calendario de dos meses**: marca cortes, pagos de tarjeta, cargos fijos y mensualidades, ingresos y días con gasto. Al tocar un día ves lo programado.
  - **Por tarjeta**: lo que llevas cargado en el periodo (el estado de cuenta que corta después), con fecha de corte y fecha límite de pago, y su desglose. También se muestran los pagos de tarjeta que vencen dentro del periodo.
  - **Guía de gasto** por categoría, con presupuesto.
- **Fijos y meses**:
  - **Cargos recurrentes** con su tarjeta; se registran con un toque cada periodo.
  - **Ingresos fijos** (sueldo, quincena).
  - **Compras a meses sin intereses**, con mensualidad (o total) y número de meses, y opción de indicar cuántas ya pagaste. Muestran “13 de 24”, cuánto falta y cuándo terminan.
- **Proyección** de 3, 6 o 12 periodos: ingresos, cargos fijos, mensualidades, gasto variable estimado (suma de presupuestos o promedio de los 3 periodos anteriores), lo libre, el acumulado y los pagos de tarjeta que vencen en cada periodo.
- **Inicio**: cómo va el periodo y los pagos de tarjeta de los próximos 7 días.
- **Excel**: hojas Movimientos (con tarjeta), Recurrentes, Meses sin intereses y Tarjetas.
- **Respaldos**: formato 5.

**Reglas**
- El estado de cuenta incluye los cargos del día siguiente al corte anterior hasta el día de corte.
- Se paga el día límite: el mismo mes del corte si ese día es mayor que el de corte; si no, el mes siguiente.
- En meses cortos, los días 29–31 pasan al último día del mes.

**Datos**: esquema IndexedDB v5 (solo añade tablas y campos). Se probó la actualización real desde la 3.1 publicada. Pruebas: 69 unitarias y 131 comprobaciones de extremo a extremo.

## Versión 3.1: Finanzas y menos emojis

**Finanzas** (nueva sección, todo en pesos MXN, guardado solo en tu iPad):

- **Movimientos**: registra gastos e ingresos con monto, categoría, fecha y nota. Se editan o eliminan (con deshacer), y se buscan y filtran por mes, tipo o categoría.
- **Resumen del mes**: ingresos, gastos, ahorrado y **disponible** (ingresos − gastos − ahorro), con selector de mes.
- **Presupuesto mensual** por categoría: barra con lo gastado, aviso al llegar al 80 % y aviso si te pasas. Las categorías se editan, se les cambia el color y se archivan.
- **Ahorros**: apartados (fondo de emergencia, viaje…) con meta opcional y fecha. Puedes aportar o retirar, pero no retirar más de lo ahorrado, y cada apartado guarda su historial.
- **Gastos fijos**: renta, internet, suscripciones… con día de pago. Cada mes muestra si ya está pagado, si vence pronto (5 días o menos) o si se venció. Con **Marcar pagado** se registra el gasto, sin duplicarlo aunque lo marques dos veces. Los meses cortos usan su último día.
- El **Inicio** muestra lo gastado, lo disponible y los pagos que se acercan. **Exportar a Excel** añade las hojas Movimientos, Ahorros y Gastos fijos (con formato de moneda). Los respaldos (formato 4) incluyen todo.
- Los montos se guardan en **centavos enteros**: las sumas nunca se descuadran por redondeo.
- La app no envía notificaciones; los recordatorios aparecen dentro de la app.

**Menos emojis**: se quitaron de saludos, frases y avisos, de las etiquetas de las tareas y de las áreas (ahora se distinguen solo por su color). Los hábitos y las metas conservan su emoji. La celebración de “todos los hábitos del día” solo aparece en el momento de completarlos.

**Datos**: esquema IndexedDB v4 (solo añade las tablas de finanzas). Pruebas: 59 unitarias y 120 comprobaciones de extremo a extremo.

## Versión 3.0: personal, alegre y enfocada en tus logros

| Área | Qué hay |
|---|---|
| **Inicio** | Saludo cálido en español (Buenos días ☀️ / tardes / noches), frase de ánimo, **racha** de días seguidos avanzando, tarjetas de colores por **área de vida** con el avance de hoy, hábitos de hoy, metas en curso y registro rápido de ánimo. |
| **Áreas de vida** | Las categorías ahora son áreas con **emoji y color** (Personal 🌿, Salud 💪, Estudios 📚, Finanzas 💸, Proyectos ✨, Trabajo 💼). El trabajo es un área más. Se eligen con un toque al crear una tarea. |
| **Hábitos** | Diarios o en días concretos. Se marcan con un toque, con **racha**, mejor racha, % de los últimos 30 días y vista de la semana. Sugerencias para empezar. Pausar (archivar) sin perder el historial. |
| **Metas** | Tres tipos: **un número** (12 libros, $20,000), **con pasos** (tareas vinculadas) o **sí/no**. Anillo de progreso, fecha límite, “¿por qué es importante para ti?” y celebración grande al lograrla. |
| **Mis logros** | Semana, mes o año: tareas completadas, hábitos cumplidos, metas logradas, racha, avance por área, tu **ánimo** de 30 días, tus notas de **gratitud** y una línea de tiempo de momentos. |
| **Diario** | Cada día: ¿cómo te sientes? (5 emojis), “Hoy agradezco…” y “Mi logro de hoy”. Todo opcional. |
| **Celebraciones** | Confeti suave y mensajes de ánimo al completar. Se desactivan en Configuración y respetan “Reducir movimiento” del iPad. |
| **Apariencia** | Nueva paleta alegre **Sorbete** (rosa coral) y esquinas redondeadas por defecto. Si ya tenías la apariencia predeterminada anterior, se actualiza sola; si habías elegido otra, se respeta. |

**Lo que se quitó de la vista (sin borrar datos):** el registro de cierre al completar, los campos personalizados, folio, responsable, fecha de inicio, historial de cambios y la sección Análisis con su tabla. Los datos que ya existieran siguen guardados y viajan en los respaldos. Se conservan las **subtareas**, los **documentos adjuntos** y **Exportar a Excel** (Configuración → Respaldos), ahora con hojas de Tareas, Subtareas, Metas, Hábitos y Resumen.

**Subtareas, más amable:** si completas una tarea con subtareas pendientes, la app pregunta si quieres marcarlas también (“Completar todo”) en lugar de bloquearte.

**Datos:** esquema IndexedDB v3 (añade metas, hábitos, registros de hábitos y diario; solo agrega, no borra). Respaldos formato 3, compatibles con 1 y 2.

## Historial: versión 2.0

| Área | Qué hay |
|---|---|
| **Apariencia** (Configuración) | 3 tipografías locales (*Playful Minimalism*: Outfit + Plus Jakarta Sans, predeterminada; *Editorial*: Instrument Serif + Instrument Sans; *Clean*: Inter), 4 paletas claras (Olive & Blush, Rose & Cream, Sage & Linen, Blue & Ivory), esquinas suaves o más redondeadas. Vista previa inmediata, **Guardar**, **Cancelar** y **Restablecer diseño original**. Se aplica antes de pintar la app (sin destellos) y viaja en los respaldos. |
| **Panel de detalle** | Botón para **expandir** a una vista amplia de dos columnas y volver al panel lateral. Secciones plegables: Planificación, Subtareas, Campos personalizados, Documentos, Seguimiento y cierre, Repetición, Notas, Historial. |
| **Subtareas** | Crear, editar, completar, reabrir, eliminar, **reordenar** (arrastrando o Alt+↑/↓) y barra de progreso. Una actividad con subtareas pendientes **no puede completarse**; la última subtarea no la cierra sola; añadir o reabrir una subtarea en una actividad completada pide confirmar su reapertura. |
| **Datos de la actividad** | Fecha de inicio, responsable, folio/referencia y estado **Cancelada** (separado de Completada). |
| **Registro de cierre** | Al completar aparece un panel breve y opcional: resultado de atención, tipo de atención, fecha efectiva, responsable, folio, observaciones y evidencia documental, con tiempo transcurrido y cumplimiento de plazo calculados. Se puede omitir y editar después. Las opciones de resultado y tipo de atención se personalizan en Configuración. |
| **Campos personalizados** | Texto corto/largo, número, fecha, selección única/múltiple, casilla e importe. Ámbito: todas las actividades, una categoría o un proyecto. Se renombran sin perder valores, se archivan sin perder datos y avisan antes de un cambio de tipo que borraría información. |
| **Documentos adjuntos** | PDF, Word (.docx), Excel (.xlsx), TXT e imágenes (máx. 25 MB c/u), guardados en IndexedDB. Nombre, tipo, tamaño, fecha, abrir, compartir/guardar en Archivos, eliminar con deshacer y descripción editable con **extracto automático** (ver abajo). |
| **Hoy** | Agrupado **por categoría** (predeterminado), por proyecto, por prioridad o sin agrupar. Grupos plegables y orden manual dentro de cada grupo. |
| **Análisis** (nueva sección) | 12 indicadores, filtros (periodo, categoría, proyecto, estado, prioridad, responsable, resultado, campos personalizados), gráficas con los colores del tema, personalización (mostrar/ocultar, reordenar) y **tabla de registros** con búsqueda, orden y selección de columnas. |
| **Excel** | **Exportar a Excel** genera un `.xlsx` real con 3 hojas: Actividades (una fila por actividad principal), Subtareas (vinculadas por ID) y Resumen (indicadores, filtros, fórmulas). Registros filtrados o todos. |
| **Historial** | Creación, cambios de estado, responsable y vencimiento, finalización, reapertura, cancelación y ediciones del cierre, con valores anteriores y nuevos. |
| **Respaldos** | JSON v2 (todo menos el contenido de los documentos) y **Respaldo completo (.zip)** con manifiesto `backup.json` + carpeta `files/`. La importación acepta ambos y respaldos v1. |

### Regla de contabilización

**La actividad principal es la unidad de análisis.** Una actividad con 5 subtareas concluidas cuenta como *1 actividad completada* y *5 subtareas ejecutadas*, nunca como 6 actividades. Las canceladas no cuentan como concluidas.

### Fórmulas y fechas de los indicadores

- **Fecha de conclusión** = fecha efectiva de atención del registro de cierre si existe; si no, la fecha en que se marcó completada.
- **Creadas** usa la fecha de creación; **completadas**, distribuciones y tiempos usan la fecha de conclusión; **pendientes** y **vencidas** son el estado de hoy (no dependen del periodo); la **tabla de registros** y el **promedio de subtareas** usan la *fecha de referencia* que elijas (creación, conclusión o vencimiento).
- **Cumplimiento de plazos (%)** = concluidas con fecha de conclusión ≤ vencimiento ÷ concluidas con vencimiento y conclusión válidos × 100.
- **Tiempo promedio de atención** = Σ días calendario de creación a conclusión ÷ nº de concluidas con fechas válidas (no son horas trabajadas; también se muestra desde la fecha de inicio cuando existe).
- **Promedio de subtareas** = nº de subtareas del conjunto ÷ nº de actividades principales del conjunto.
- Si un denominador es 0 se muestra **“Sin datos suficientes”**; nunca se inventan valores.

### Descripción automática de documentos (privacidad)

El texto se extrae **en el propio iPad** (TXT, Word, Excel y PDF con texto; el lector de PDF se descarga con la app y funciona sin conexión). La descripción es un **extracto** del documento —título y primeras frases, recortado a unas 20–50 palabras— y se etiqueta como “Extracto automático”: **no es un resumen redactado por IA**. Puedes editarla o regenerarla. Las imágenes y los PDF escaneados requieren OCR, que no está incluido: la app lo indica y puedes escribir la descripción a mano. Nada se envía a ningún servicio.

**Opciones para resúmenes inteligentes (no implementadas; requieren tu decisión):**

| Opción | Calidad | Privacidad | Costo | Limitaciones |
|---|---|---|---|---|
| Modelo de IA local en el navegador (WebGPU/WASM) | Media | Total (todo en el iPad) | Gratis | Descarga de 0.5–2 GB, lento y con poca memoria en iPad; compatibilidad de WebGPU en Safari aún irregular |
| API externa (p. ej. Claude API) | Alta | Los documentos salen del dispositivo hacia el proveedor | De pago por uso | Requiere conexión, clave de API y un servidor intermedio para no exponer la clave en la app |
| OCR local (Tesseract.js) para imágenes/escaneos | Extrae texto, no resume | Total | Gratis | ~10–20 MB adicionales y varios segundos por página en iPad |

---

## Usarla en tu iPad (resumen)

1. Publica la app en un hosting HTTPS (abajo: GitHub Pages, gratis).
2. Abre la URL en **Safari** del iPad.
3. Toca **Compartir** → **Añadir a pantalla de inicio** → **Añadir**.
4. Ábrela desde el ícono: se abre a pantalla completa, sin barra de Safari.
5. Úsala una vez con conexión; desde ese momento funciona sin internet.

---

## 1. Desarrollo

Requiere Node.js 20 o superior en una computadora (o en un entorno en la nube como Claude Code).

```bash
npm install
```

```bash
npm run dev
```

Abre la URL que muestra la terminal. En desarrollo el service worker está desactivado (para que siempre veas los cambios).

Pruebas unitarias (lógica de datos, recurrencias, respaldos):

```bash
npm test
```

## 2. Versión de producción

```bash
npm run build
```

```bash
npx vite preview --port 4173
```

`npm run build` revisa los tipos, genera `dist/` con el service worker y el manifest. Para la prueba de extremo a extremo (requiere Playwright con Chromium y la vista previa en marcha):

```bash
npm run test:e2e
```

## 3. Publicar en GitHub Pages (recomendado, gratis)

El repositorio ya incluye el flujo `.github/workflows/deploy.yml`.

1. En GitHub, abre el repositorio → **Settings** → **Pages**.
2. En *Build and deployment → Source* elige **GitHub Actions**.
3. Fusiona los cambios en la rama `main` (por ejemplo, aceptando el pull request). El flujo instala, ejecuta las pruebas, compila y publica.
4. La app quedará en `https://<tu-usuario>.github.io/<nombre-del-repositorio>/` (la URL exacta aparece en la pestaña **Actions** y en **Settings → Pages**).

Todo esto se puede hacer desde Safari en el iPad, en github.com.

**Alternativa: Cloudflare Pages.** Conecta el repositorio, comando de compilación `npm run build`, carpeta de salida `dist`. La app usa rutas relativas y navegación con `#`, así que funciona en la raíz o en una subcarpeta sin configuración extra.

> Importante: los datos se guardan por **origen** (dominio). Si cambias de URL, la nueva dirección empezará vacía: exporta un respaldo en la URL anterior e impórtalo en la nueva.

## 4–5. Abrir en Safari y añadir a la pantalla de inicio

1. Abre la URL publicada en **Safari** (no en Chrome ni dentro de otra app: solo Safari permite instalarla en iPadOS).
2. Toca el botón **Compartir** (cuadro con flecha hacia arriba, en la barra superior).
3. Elige **Añadir a pantalla de inicio**. Si no lo ves, desliza la lista o toca *Editar acciones*.
4. Deja el nombre **Daily Edit** y toca **Añadir**.
5. Abre la app desde el nuevo ícono. Se abrirá en modo *standalone* (sin barra de direcciones).

La sección **Configuración → Instalar en tu iPad** repite estas instrucciones dentro de la app.

## 6. Confirmar que funciona sin conexión

1. Abre la app instalada con conexión y navega un poco (esto termina de guardar la app en caché).
2. Cierra la app por completo (desliza hacia arriba en el selector de apps).
3. Activa el **Modo avión**.
4. Abre la app desde el ícono: debe cargar, mostrar el aviso “Sin conexión” y dejarte crear, editar, completar y eliminar tareas.
5. Desactiva el Modo avión: todo lo que hiciste sigue ahí (nunca se envió a ningún servidor).

## 7. Actualizar la app

1. Haz cambios en el código y súbelos a `main` (o fusiona un pull request). GitHub Pages publica la nueva versión.
2. Al abrir la app con conexión, verás el aviso **“Hay una nueva versión”**. Toca **Actualizar** cuando quieras.
3. La actualización **no** se aplica sola: así nunca se interrumpe una edición. Los datos están en IndexedDB, separados de la caché de la app, por lo que actualizar no los toca.
4. Si cambias el esquema de datos, añade una nueva versión en `src/db/db.ts` (Dexie aplica las migraciones en orden y de forma transaccional) y súbele la versión a `package.json`.

> **Al pasar de la 1.0 a la 2.0**: antes de tocar **Actualizar**, exporta un respaldo desde la versión 1.0. La migración solo añade tablas y campos (no borra nada) y guarda una copia interna de tus tareas y proyectos previos (`preMigration-v2`), pero un respaldo propio es la protección más segura.

## 8. Respaldar y recuperar tus datos

**Exportar:** Configuración → **Exportar mis datos** (JSON, sin el contenido de los documentos) o **Respaldo completo (.zip)** (incluye los documentos). En iPad se abre la hoja de compartir: elige **Guardar en Archivos** (por ejemplo, en iCloud Drive). La app confirma que generó el archivo, pero no puede verificar dónde lo guardaste.

**Importar:** Configuración → **Importar respaldo** → elige el `.json` o `.zip` → revisa la vista previa → elige:

- **Fusionar**: añade lo nuevo y conserva lo tuyo. Si una tarea, proyecto, categoría o campo personalizado existe en ambos lados (mismo id), se queda la versión con la fecha de modificación más reciente. Las etiquetas con el mismo nombre se unifican. Los documentos se añaden sin sobrescribir los locales. Se conserva tu configuración actual (incluida la apariencia).
- **Reemplazar**: sustituye todo por el contenido del archivo. Requiere marcar una confirmación explícita y te ofrece exportar antes.

La importación ocurre en una sola transacción: si algo falla, no cambia nada. Además se guarda una copia del estado anterior y puedes volver a él desde **Configuración → Respaldos → Restaurar ese estado**.

### Sobre la conservación de los datos

Los datos viven únicamente en el almacenamiento del navegador para esta URL, **sin cifrado propio de la app**. La app solicita almacenamiento persistente, pero el navegador puede no concederlo. iPadOS puede borrar datos de sitios web en algunos casos (poco espacio, borrar el historial/datos de Safari, desinstalar el ícono, largos periodos sin uso). Instalarla en la pantalla de inicio reduce el riesgo, pero no lo elimina: **exporta respaldos con regularidad**.

---

## Si usas Claude Code desde el iPad

Claude Code en la web o en la app se ejecuta en un **entorno en la nube**, no en tu iPad. Desde ahí sí se puede: instalar dependencias, compilar, ejecutar pruebas (unitarias y de navegador), hacer commits y subirlos a GitHub. Lo que **no** puede hacerse ahí, y debes hacer tú:

- Activar GitHub Pages (Settings → Pages → Source: GitHub Actions) y fusionar el pull request a `main` (desde github.com en Safari).
- Abrir la URL publicada en Safari, instalarla y comprobar el modo sin conexión en tu iPad real.

No necesitas instalar nada en el iPad: ni Node ni terminal.

---

## Arquitectura

React 19 + TypeScript + Vite, IndexedDB con Dexie, íconos Lucide, `vite-plugin-pwa` (Workbox). Sin CDNs: las fuentes Inter y DM Serif Display se incluyen en el paquete y se guardan en la caché offline.

```
src/
  domain/         Lógica pura y tipada (sin interfaz)
    types.ts        Modelos: Task, Project, Category, Tag, Settings…
    dates.ts        Fechas locales 'AAAA-MM-DD' y formato es-MX
    recurrence.ts   Cálculo de la siguiente ocurrencia (reglas documentadas)
    selectors.ts    Hoy, Inbox, Próximamente, agrupación, búsqueda, orden, filtros
    analytics.ts    Indicadores y fórmulas (unidad de análisis: actividad principal)
    records.ts      Columnas de la tabla de registros y del Excel
    validate.ts     Validación/normalización (escrituras e importaciones)
  db/             Persistencia
    db.ts           Esquema Dexie y migraciones
    repo.ts         Todas las escrituras (transaccionales)
    backup.ts       Exportar (JSON y ZIP) / validar / importar / restaurar
  export/         Escritor XLSX real (sobre fflate) y libro de 3 hojas
  docs/           Extracción local de texto y descripción por extracto
  theme.ts        Sistema de temas (paletas, tipografías, esquinas)
  state/          Contextos: datos en vivo (liveQuery), navegación, avisos
  hooks/          Acciones de tareas con deshacer, listas, atajos
  components/     Navegación, filas, detalle, captura rápida, modales…
  pages/          Dashboard, Listas, Proyectos, Calendario, Completadas, Revisión, Configuración
  pwa/            Registro del service worker y avisos
  styles/         tokens.css (paleta y escala), base, layout, componentes, páginas
public/icons/     Íconos PNG generados desde SVG (npm run icons)
tests/            Pruebas unitarias (Vitest + fake-indexeddb)
scripts/          Generador de íconos y prueba de extremo a extremo
```

**Decisiones clave**

- **Navegación con `#`**: funciona en cualquier hosting estático y sin conexión, sin reglas de redirección.
- **Caché de la app ≠ datos personales**: el service worker solo precachea archivos de la app; las tareas viven en IndexedDB.
- **Actualización con aviso** (`registerType: 'prompt'`): nunca se recarga la app sin tu permiso.
- **Recurrencias por calendario**: al completar una ocurrencia se crea la siguiente fecha posterior a su vencimiento (saltando fechas pasadas para no acumular vencidas). La completada queda en el historial. La creación es transaccional y verifica `[seriesId+dueDate]`, así que reiniciar o completar dos veces no duplica. Reabrir una ocurrencia retira la siguiente si aún no la habías tocado. Los meses conservan el día de anclaje (31 → último día del mes).
- **Rendimiento**: cada tabla se observa por separado; las filas se memorizan por `id + updatedAt`, así que cambiar una tarea no vuelve a dibujar las demás.
- **Migración**: si existían tareas de la versión anterior (lista en `localStorage`), se importan una sola vez al Inbox sin borrar el original.

### Formato del respaldo (v1)

```json
{
  "format": "the-daily-edit-backup",
  "formatVersion": 1,
  "appVersion": "1.0.0",
  "schemaVersion": 1,
  "exportedAt": "2026-11-02T18:00:00.000Z",
  "data": { "tasks": [], "projects": [], "categories": [], "tags": [], "settings": {}, "activity": [] }
}
```

---

## Pruebas

**Automatizadas (ejecutadas en el entorno de desarrollo):**

- **3.0:** 50 pruebas unitarias (nuevas: migración v2→v3, metas, hábitos y rachas, “Completar todo”, respaldo v3) y 94 comprobaciones de extremo a extremo (nuevas: paleta por defecto, áreas con emoji, captura rápida por área, hábitos y celebración, metas numéricas y con pasos, diario, Mis logros, Excel con metas y hábitos, respaldo v3, metas sin conexión). Además se probó en navegador la actualización real desde la 2.0 publicada: aviso de nueva versión, datos conservados y nueva apariencia aplicada.

- 41 pruebas unitarias. Nuevas en 2.0: migración v1→v2 sin pérdida, bloqueo de cierre con subtareas pendientes, reapertura confirmada, registro de cierre (la fecha efectiva histórica no se sobrescribe), cancelación, historial con valores previos, conversiones de tipo de campos, documentos (alta, tipos no admitidos, deshacer, eliminación en cascada), respaldo ZIP ida y vuelta, respaldos v1, fórmulas de indicadores (subtareas no cuentan como actividades, sin divisiones entre cero, fecha efectiva), Excel válido de 3 hojas con protección contra fórmulas, extracción de .docx y descripción por extracto. Desde 1.0: recurrencias (diaria, semanal con días, cada N semanas, día 31, 29 de febrero, sin acumular vencidas, fecha fin), CRUD, deshacer, reordenar, eliminar categoría/proyecto sin perder tareas, exportar/importar (reemplazo, fusión, unificación de etiquetas, archivos inválidos, referencias rotas), restaurar estado previo, migración de `localStorage`, selectores.
- Prueba de extremo a extremo en Chromium (Playwright) sobre la versión de producción: 81 comprobaciones. Nuevas en 2.0: vista previa/cancelar/guardar/restablecer apariencia y su aplicación antes de cargar la app, campos personalizados, panel expandido, subtareas y reglas de cierre, registro de cierre, historial, extracto automático de un documento, Hoy agrupado y plegable, indicadores y filtros de Análisis, Excel real (3 hojas, campos personalizados, subtareas sin duplicar), respaldo ZIP con documentos (exportar e importar) y Análisis sin conexión. Desde 1.0: service worker, manifest, crear/editar/completar/deshacer/eliminar, persistencia tras recargar, recurrencia sin duplicados, proyectos y avance, búsqueda, exportar e importar, archivo inválido, texto con HTML mostrado como texto, **modo sin conexión** (abrir, crear y persistir), atajos de teclado y ausencia de desplazamiento horizontal en 1180×820, 820×1180 y 390×844.

**Requieren comprobación manual en un iPad físico** (no tengo acceso a uno; Chromium no es Safari):

- Instalación desde Safari y apertura en modo standalone; ícono en la pantalla de inicio.
- Funcionamiento con Modo avión tras la instalación.
- Hoja de compartir → Guardar en Archivos al exportar (JSON, ZIP y Excel); selector de Archivos al importar y al adjuntar documentos.
- Abrir documentos adjuntos desde la app instalada (Safari puede abrirlos en una vista propia o pasar a la hoja de compartir).
- Lectura de PDF reales con pdf.js en Safari de iPadOS y rendimiento con documentos grandes.
- Selectores nativos de fecha/hora, arrastrar para reordenar con el dedo y con Apple Pencil, teclado externo, áreas seguras, VoiceOver.

## Limitaciones conocidas

- Sin sincronización entre dispositivos (por diseño: todo es local). Para pasar datos a otro equipo, usa exportar/importar.
- Sin recordatorios ni notificaciones push.
- Los datos dependen de la política de almacenamiento de Safari/iPadOS (ver arriba).
- Reordenar manualmente está disponible en Inbox, Hoy y proyectos con “Orden manual”; Próximamente se ordena siempre por fecha.
- La descripción automática es un extracto, no un resumen de IA; las imágenes y los PDF escaneados no se describen (sin OCR).
- Límite de 25 MB por documento; el espacio total depende de lo que Safari conceda a la app.
- La vista expandida del panel no se recuerda entre sesiones (siempre abre en modo lateral).
- Las recurrencias personalizadas cubren “cada N días/semanas/meses/años”, días concretos de la semana y fecha de fin; no reglas tipo “el segundo martes de cada mes”.
- `npm audit` señala avisos moderados en dependencias de compilación de Workbox (`ejs`/`jake`); no forman parte de la app que se publica.
