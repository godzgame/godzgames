// Solo desarrollo: lista de más vendidos de Mercado Libre dentro del panel local.
// No forma parte del sitio publicado.
const CHIPS = ['joystick ps5', 'joystick xbox', 'control nintendo switch', 'audífonos gamer', 'teclado gamer', 'mouse gamer', 'tarjeta microsd', 'silla gamer', 'consola de videojuegos', 'volante para videojuegos'];
const ESTILO_BOTON = 'padding:9px 14px;border:0;border-radius:8px;background:#8b00ff;color:#fff;font-weight:700;font-size:.85rem;cursor:pointer;';
const ESTILO_ENLACE = 'display:block;text-align:center;text-decoration:none;padding:8px 10px;border-radius:8px;border:1px solid #3a3a52;color:#e6e6f0;font-size:.82rem;';
const ESTILO_CAMPO = 'min-width:0;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #444;background:#0e0e14;color:#fff;font-size:.85rem;';

function el(tag, props, hijos) {
  const e = document.createElement(tag);
  Object.keys(props || {}).forEach((k) => {
    if (k === 'style') e.style.cssText = props[k];
    else if (k === 'texto') e.textContent = props[k];
    else e.setAttribute(k, props[k]);
  });
  (hijos || []).forEach((h) => e.appendChild(h));
  return e;
}

async function guardadosActuales() {
  try {
    const r = await fetch('/src/data/affiliates.json?t=' + Date.now());
    const j = await r.json();
    return {
      ids: new Set(j.map((x) => x.productId || x.id)),
      titulos: new Set(j.map((x) => String(x.title || '').trim().toLowerCase()))
    };
  } catch (e) {
    return { ids: new Set(), titulos: new Set() };
  }
}

function tarjeta(p, guardados) {
  const img = el('img', { src: p.imagen, alt: p.nombre, loading: 'lazy', referrerpolicy: 'no-referrer', style: 'width:100%;height:150px;object-fit:contain;background:#fff;border-radius:8px;' }, []);
  img.addEventListener('error', () => { img.style.opacity = '0.2'; });
  const insignia = el('span', { texto: '#' + p.posicion + ' más vendido', style: 'font-size:.7rem;font-weight:bold;padding:2px 8px;border-radius:999px;background:#ffd400;color:#000;align-self:flex-start;' }, []);
  const nombre = el('div', { texto: p.nombre, style: 'font-weight:700;font-size:.9rem;line-height:1.35;word-break:break-word;' }, []);
  const ver = el('a', { href: p.enlace, target: '_blank', rel: 'noopener', texto: '🛍️ Ver ficha en Mercado Libre', style: ESTILO_ENLACE }, []);
  const campo = el('input', { type: 'text', placeholder: 'Pega aquí el enlace o el texto de Compartir', style: ESTILO_CAMPO + 'width:100%;' }, []);
  const guardar = el('button', { type: 'button', texto: 'Guardar oferta', style: ESTILO_BOTON + 'width:100%;' }, []);
  const msg = el('div', { style: 'font-size:.8rem;min-height:1em;word-break:break-word;' }, []);
  const descartar = el('button', { type: 'button', texto: '✖', title: 'Descartar esta tarjeta', style: 'position:absolute;top:8px;right:8px;width:26px;height:26px;border:0;border-radius:50%;background:rgba(0,0,0,.65);color:#fff;cursor:pointer;' }, []);
  const tarj = el('div', { style: 'position:relative;min-width:0;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:12px;background:#16161f;border:1px solid #2a2a3d;overflow:hidden;' }, [img, insignia, nombre, ver, campo, guardar, msg, descartar]);

  const yaPorId = guardados.ids.has(p.id);
  const yaPorTitulo = guardados.titulos.has(String(p.nombre).trim().toLowerCase());
  if (yaPorId || yaPorTitulo) {
    tarj.insertBefore(el('div', { texto: '✔ Ya está en OFERTAS', style: 'font-size:.75rem;color:#6fdc8c;' }, []), nombre);
  }
  descartar.addEventListener('click', () => tarj.remove());

  guardar.addEventListener('click', async () => {
    const m = campo.value.match(/https:\/\/meli\.la\/[A-Za-z0-9]+/);
    const link = m ? m[0] : '';
    if (link === '') { msg.textContent = 'No encuentro un enlace https://meli.la/... en lo que pegaste.'; return; }
    if (yaPorTitulo && yaPorId === false && window.confirm('Ya hay una oferta con este mismo nombre. ¿Agregar otra de todos modos?') === false) return;
    guardar.disabled = true;
    msg.textContent = 'Guardando ' + link + ' ...';
    try {
      const r = await fetch('/api/ml/guardar-oferta', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Godz-Admin': '1' }, body: JSON.stringify({ productId: p.id, title: p.nombre, link: link, thumbnail: p.imagen }) });
      const j = await r.json();
      if (r.ok === false) throw new Error(j.error || ('HTTP ' + r.status));
      const texto = '✅ Oferta ' + j.accion + ' (' + link + '). Total en OFERTAS: ' + j.total + '. Falta hacer commit y push.';
      sessionStorage.setItem('mv_msg', texto);
      msg.textContent = texto;
    } catch (e) {
      msg.textContent = '❌ ' + e.message;
      guardar.disabled = false;
    }
  });
  return tarj;
}

function iniciar() {
  const grid = document.getElementById('admin-affiliates-grid');
  if (grid === null || grid.parentElement === null) return;
  const padre = grid.parentElement;

  const banner = el('div', { style: 'font-size:.85rem;color:#6fdc8c;' }, []);
  const estado = el('div', { style: 'font-size:.85rem;color:#ccc;' }, []);
  const resultados = el('div', { style: 'display:grid;gap:14px;width:100%;' }, []);
  const entrada = el('input', { type: 'text', placeholder: 'Ej.: joystick ps5, audífonos gamer, silla gamer...', style: ESTILO_CAMPO + 'flex:1;min-width:220px;' }, []);
  const boton = el('button', { type: 'button', texto: 'Buscar más vendidos', style: ESTILO_BOTON }, []);
  const tam = el('select', { style: ESTILO_CAMPO }, [
    el('option', { value: '200', texto: 'Tarjetas pequeñas' }, []),
    el('option', { value: '260', texto: 'Tarjetas medianas' }, []),
    el('option', { value: '340', texto: 'Tarjetas grandes' }, [])
  ]);
  const fila = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;' }, [entrada, boton, tam]);
  const chips = el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;' }, []);

  function aplicarTamano() {
    const n = Number(tam.value) || 260;
    resultados.style.gridTemplateColumns = 'repeat(auto-fill,minmax(min(100%,' + n + 'px),1fr))';
    sessionStorage.setItem('mv_tam', String(n));
  }
  tam.value = sessionStorage.getItem('mv_tam') || '260';
  tam.addEventListener('change', aplicarTamano);
  aplicarTamano();

  async function buscar(q) {
    estado.textContent = '⏳ Consultando Mercado Libre...';
    resultados.textContent = '';
    try {
      const r = await fetch('/api/ml/mas-vendidos?q=' + encodeURIComponent(q));
      const j = await r.json();
      if (r.ok === false) throw new Error(j.error || ('HTTP ' + r.status));
      if (j.aviso) { estado.textContent = j.aviso; return; }
      const guardados = await guardadosActuales();
      estado.textContent = 'Categoría: ' + (j.categoria ? j.categoria.nombre : '?') + ' · ' + j.resultados.length + ' productos' + (j.omitidos > 0 ? ' (' + j.omitidos + ' sin ficha)' : '') + '. Es la lista de TODA la categoría: descarta con ✖ lo que no sea de videojuegos.';
      j.resultados.forEach((p) => resultados.appendChild(tarjeta(p, guardados)));
    } catch (e) {
      estado.textContent = '❌ ' + e.message;
    }
  }

  boton.addEventListener('click', () => {
    const q = entrada.value.trim();
    if (q.length < 2) return;
    sessionStorage.setItem('mv_q', q);
    buscar(q);
  });
  entrada.addEventListener('keydown', (e) => { if (e.key === 'Enter') boton.click(); });
  CHIPS.forEach((c) => {
    const b = el('button', { type: 'button', texto: c, style: 'padding:5px 11px;border-radius:999px;border:1px solid #3a3a52;background:#1b1b28;color:#e6e6f0;font-size:.8rem;cursor:pointer;' }, []);
    b.addEventListener('click', () => { entrada.value = c; boton.click(); });
    chips.appendChild(b);
  });

  const seccion = el('div', { style: 'margin-bottom:24px;display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:12px;background:#12121a;border:1px solid #2a2a3d;box-sizing:border-box;width:100%;' }, [
    el('h3', { texto: '🔥 Más vendidos de Mercado Libre', style: 'margin:0;' }, []),
    el('p', { texto: 'Elige un producto, abre su ficha, genera tu enlace meli.la con el botón Compartir, pégalo aquí y guarda. No se guardan precios.', style: 'margin:0;font-size:.85rem;color:#aaa;' }, []),
    fila, chips, banner, estado, resultados
  ]);
  padre.insertBefore(seccion, padre.firstChild);

  const mensaje = sessionStorage.getItem('mv_msg');
  if (mensaje) { banner.textContent = mensaje; sessionStorage.removeItem('mv_msg'); }
  const previo = sessionStorage.getItem('mv_q');
  if (previo) { entrada.value = previo; buscar(previo); }
}

iniciar();
