// Herramientas SOLO para desarrollo (npm run dev). No forman parte del sitio publicado.
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://api.mercadolibre.com';

function leerEnv() {
  const out = {};
  try {
    const txt = fs.readFileSync(path.resolve(process.cwd(), '.env'), 'utf8');
    txt.split('\n').forEach((linea) => {
      if (linea.trim().startsWith('#')) return;
      const m = linea.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    });
  } catch (e) { /* sin .env */ }
  return out;
}

let tokenCache = { valor: '', expira: 0 };
async function obtenerToken() {
  if (tokenCache.valor !== '' && Date.now() < tokenCache.expira) return tokenCache.valor;
  const env = leerEnv();
  if (env.ML_CLIENT_ID === undefined || env.ML_CLIENT_SECRET === undefined) throw new Error('Faltan ML_CLIENT_ID o ML_CLIENT_SECRET en .env');
  const cuerpo = new URLSearchParams({ grant_type: 'client_credentials', client_id: env.ML_CLIENT_ID, client_secret: env.ML_CLIENT_SECRET });
  const r = await fetch(API + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: cuerpo.toString() });
  const j = await r.json();
  if (r.ok === false || j.access_token === undefined) throw new Error('Mercado Libre rechazo las credenciales (HTTP ' + r.status + ')');
  tokenCache = { valor: j.access_token, expira: Date.now() + 4 * 60 * 60 * 1000 };
  return tokenCache.valor;
}

async function pedir(ruta, token) {
  const r = await fetch(API + ruta, { headers: { Accept: 'application/json', Authorization: 'Bearer ' + token } });
  if (r.ok === false) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
  return await r.json();
}

async function destacadosDe(catId, token) {
  try {
    const hl = await pedir('/highlights/MLM/category/' + catId, token);
    return (hl.content || []).length > 0 ? hl.content : null;
  } catch (e) {
    return null;
  }
}

async function masVendidos(q) {
  const token = await obtenerToken();
  const candidatos = await pedir('/sites/MLM/domain_discovery/search?limit=4&q=' + encodeURIComponent(q), token);
  let elegido = null;
  for (const cand of candidatos) {
    const intentos = [{ id: cand.category_id, nombre: cand.category_name || '' }];
    try {
      const cat = await pedir('/categories/' + cand.category_id, token);
      const ruta = cat.path_from_root || [];
      if (ruta.length > 1) intentos.push({ id: ruta[ruta.length - 2].id, nombre: ruta[ruta.length - 2].name });
    } catch (e) { /* sin categoria padre */ }
    for (const it of intentos) {
      const contenido = await destacadosDe(it.id, token);
      if (contenido !== null) { elegido = { categoria: it, contenido: contenido }; break; }
    }
    if (elegido !== null) break;
  }
  if (elegido === null) return { categoria: null, resultados: [], omitidos: 0, aviso: 'No encontre una lista de mas vendidos para esa busqueda. Prueba con otras palabras.' };

  const productos = elegido.contenido.slice(0, 14).filter((c) => c.type === 'PRODUCT').slice(0, 8);
  const detalles = await Promise.all(productos.map(async (c) => {
    try {
      const p = await pedir('/products/' + c.id, token);
      const foto = p.pictures && p.pictures[0] && p.pictures[0].url ? String(p.pictures[0].url).replace(/^http:\/\//, 'https://') : '';
      return { posicion: c.position, id: c.id, nombre: p.name || '', imagen: foto, enlace: 'https://www.mercadolibre.com.mx/p/' + c.id };
    } catch (e) {
      return null;
    }
  }));
  const resultados = detalles.filter((d) => d !== null && d.nombre !== '');
  return { categoria: elegido.categoria, resultados: resultados, omitidos: productos.length - resultados.length };
}

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let datos = '';
    req.on('data', (c) => {
      datos += c;
      if (datos.length > 20000) { reject(new Error('Cuerpo demasiado grande')); req.destroy(); }
    });
    req.on('end', () => resolve(datos));
    req.on('error', reject);
  });
}

function guardarOferta(d) {
  const id = String(d.productId || '');
  const titulo = String(d.title || '').trim();
  const enlace = String(d.link || '').trim();
  const imagen = String(d.thumbnail || '').trim();
  if (/^MLM[A-Za-z0-9]+$/.test(id) === false) throw new Error('Codigo de producto no valido');
  if (/^https:\/\/meli\.la\/[A-Za-z0-9]+$/.test(enlace) === false) throw new Error('El enlace debe ser un meli.la (https://meli.la/...)');
  if (titulo.length < 3 || titulo.length > 200) throw new Error('Titulo no valido');
  if (/^https:\/\/[a-z0-9.-]*mlstatic\.com\//.test(imagen) === false) throw new Error('Imagen no valida');
  const archivo = path.resolve(process.cwd(), 'src/data/affiliates.json');
  const crudo = fs.readFileSync(archivo, 'utf8');
  const lista = JSON.parse(crudo);
  if (Array.isArray(lista) === false) throw new Error('affiliates.json no es una lista');
  let indent = null;
  const base = crudo.replace(/\n$/, '');
  for (const ind of [2, 4, '\t']) { if (JSON.stringify(lista, null, ind) === base) { indent = ind; break; } }
  if (indent === null) throw new Error('No puedo reproducir el formato de affiliates.json');
  const texto = String(d.generatedText || '').trim().slice(0, 400);
  const nueva = {
    productId: id,
    title: titulo,
    link: enlace,
    generatedText: texto !== '' ? texto : 'Disponible en Mercado Libre. Consulta el precio, el envío y la disponibilidad actualizados en la tienda.',
    price: null,
    thumbnail: imagen,
    savedAt: new Date().toISOString()
  };
  const pos = lista.findIndex((x) => (x.productId || x.id) === id);
  if (pos >= 0) lista[pos] = nueva; else lista.unshift(nueva);
  fs.writeFileSync(archivo, JSON.stringify(lista, null, indent) + (crudo.endsWith('\n') ? '\n' : ''));
  return { ok: true, total: lista.length, accion: pos >= 0 ? 'actualizada' : 'agregada' };
}

export function herramientasAdminDev() {
  return {
    name: 'herramientas-admin-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname.startsWith('/api/ml/') === false) return next();
        const responder = (codigo, obj) => {
          res.statusCode = codigo;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(obj));
        };
        try {
          if (url.pathname === '/api/ml/mas-vendidos' && req.method === 'GET') {
            const q = (url.searchParams.get('q') || '').trim();
            if (q.length < 2 || q.length > 80) return responder(400, { error: 'Busqueda no valida' });
            return responder(200, await masVendidos(q));
          }
          if (url.pathname === '/api/ml/guardar-oferta' && req.method === 'POST') {
            if (req.headers['x-godz-admin'] !== '1') return responder(403, { error: 'Solicitud no autorizada' });
            const origen = req.headers.origin;
            if (origen !== undefined && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origen) === false) return responder(403, { error: 'Origen no permitido' });
            const datos = JSON.parse(await leerCuerpo(req));
            return responder(200, guardarOferta(datos));
          }
          return responder(404, { error: 'No existe' });
        } catch (e) {
          return responder(500, { error: String(e.message || e) });
        }
      });
    }
  };
}
