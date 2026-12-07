import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------- Ajustes ----------
const TZ = 'Europe/Madrid';
const MOVIL = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const DPR_NITIDO = Math.min(window.devicePixelRatio || 1, 2);
const DPR_MOVIMIENTO = Math.min(DPR_NITIDO, 1.25);
let dprActual = DPR_NITIDO;
const QUIETO = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEBUG = /[?&]fps=1/.test(location.search);
const W = 28, D = 20, H = 7, LOSA = 0.5;          // medidas de una planta
const AZ0 = Math.PI / 4, EL0 = 0.56;
const CX = -3.6, CZ = -2.8;               // encuadre: rincón del fondo arriba a la izquierda                 // cámara isométrica
const ESTADO_TXT = { trabajando: 'Trabajando', esperando: 'Esperando', descansando: 'Descansando', error: 'Error' };
const ESTADO_COL = { trabajando: '#3B82F6', esperando: '#F59E0B', descansando: '#A3A3A3', error: '#EF4444' };
const HECHO = /(terminad|entregad|enviad|al día|listo|lista|hecho|cerrad|resuelt|guardó|completad)/i;
const PALETAS = [
  ['#2563EB', '#3B82F6', '#1D4ED8', '#60A5FA', '#0EA5E9', '#2563EB'],
  ['#22C55E', '#84CC16', '#16A34A', '#4ADE80', '#10B981', '#65A30D'],
  ['#DC2626', '#EF4444', '#F43F5E', '#B91C1C', '#FB7185', '#E11D48'],
  ['#7C3AED', '#8B5CF6', '#A855F7', '#6D28D9', '#C084FC', '#9333EA'],
  ['#0891B2', '#14B8A6', '#06B6D4', '#0D9488', '#22D3EE', '#0E7490'],
  ['#EA580C', '#F97316', '#D97706', '#FB923C', '#C2410C', '#F59E0B'],
];
const DECOR = ['contenido', 'investigacion', 'ventas', 'operaciones'];
const FUENTE = 'Inter,"SF Pro Display",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const hora = (d) => new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(d);
const enlaceSeguro = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
function semilla(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296; }

// ---------- Datos ----------
let datos;
try {
  const r = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' });
  datos = await r.json();
} catch (e) {
  $('#cargando').textContent = 'No se ha podido cargar la oficina. Recarga la página.';
  throw e;
}
const deps = [...(datos.departamentos || [])].sort((a, b) => a.planta - b.planta);
const bots = (datos.bots || []).filter((b) => deps.some((d) => d.id === b.departamento));
const estadoDe = (b) => (ESTADO_TXT[b.estado] ? b.estado : 'descansando');
const actualizado = new Date(datos.actualizado);
const horaAct = isNaN(actualizado) ? '--:--' : hora(actualizado);
deps.forEach((d, i) => { d.i = i; d.bots = bots.filter((b) => b.departamento === d.id); d.decor = DECOR[(deps.length - 1 - i) % DECOR.length]; d.pal = PALETAS[i % PALETAS.length]; });
bots.forEach((b) => { const d = deps.find((x) => x.id === b.departamento); b.dep = d; b.k = d.bots.indexOf(b); b.color = d.pal[b.k % d.pal.length]; b.est = estadoDe(b); b.hecho = b.est !== 'esperando' && b.est !== 'error' && HECHO.test(b.actividad || ''); b.url = b.enlace ? enlaceSeguro(b.enlace) : null; });

// ---------- Render ----------
const canvas = $('#escena');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(dprActual);
renderer.setSize(innerWidth, innerHeight, false);
function aplicarDpr(v) {
  if (Math.abs(v - dprActual) < 0.01) return;
  dprActual = v;
  renderer.setPixelRatio(v);
}
renderer.info.autoReset = true;

const scene = new THREE.Scene();
const FONDO = { dia: new THREE.Color('#F5E6DE'), noche: new THREE.Color('#161514') };
scene.background = FONDO.dia.clone();

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
const amb = new THREE.AmbientLight('#FFEDE5', 0.66 * Math.PI);
const sol = new THREE.DirectionalLight('#FFF4EE', 0.4 * Math.PI);
const DIRSOL = new THREE.Vector3(0.5, 0.8, 0.33).normalize();
sol.position.copy(DIRSOL);
scene.add(amb, sol);

// ---------- Geometría compartida ----------
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cil: new THREE.CylinderGeometry(1, 1, 1, 18),
  cil8: new THREE.CylinderGeometry(1, 1, 1, 8),
  esf: new THREE.SphereGeometry(1, 14, 10),
  esfB: new THREE.SphereGeometry(1, 24, 16),
};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function mat4(x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}
class Lote {
  constructor() { this.partes = []; }
  add(geo, color, m) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (m) g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.partes.push(g);
    return this;
  }
  caja(w, h, d, x, y, z, color, ry = 0) { return this.add(G.box, color, mat4(x, y, z, w, h, d, ry)); }
  cil(r, h, x, y, z, color, seg8 = false) { return this.add(seg8 ? G.cil8 : G.cil, color, mat4(x, y, z, r, h, r)); }
  esf(r, x, y, z, color) { return this.add(G.esf, color, mat4(x, y, z, r, r, r)); }
  malla(material, sombra = true, recibe = true) {
    if (!this.partes.length) return null;
    const geo = mergeGeometries(this.partes, false);
    this.partes.forEach((g) => g.dispose());
    const m = new THREE.Mesh(geo, material);
    m.castShadow = sombra; m.receiveShadow = recibe; m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
}

const MAT = {
  fijo: new THREE.MeshLambertMaterial({ vertexColors: true }),
  pantalla: new THREE.MeshBasicMaterial({ vertexColors: true }),
  vidrio: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, depthWrite: false }),
  avatar: new THREE.MeshLambertMaterial({ vertexColors: true }),
};
const C = {
  suelo: '#EADCD2', pared: '#FFF6F1', mesa: '#F8F8F8', pata: '#C9C2BE', sep: '#D6D0CC', silla: '#1E2533', sillaB: '#2B3344',
  negro: '#16181D', maceta: '#F4F1EE', hoja: '#8CC97B', hoja2: '#79BC6A', borde: '#EFE6E0', cristal: '#0E0F12', marco: '#DCD1CA',
};

// ---------- Texturas de lienzo ----------
function lienzo(w, h, dibujar) {
  const escala = Math.max(2, Math.round(DPR_NITIDO));
  const c = document.createElement('canvas'); c.width = Math.round(w * escala); c.height = Math.round(h * escala);
  const g = c.getContext('2d'); g.scale(escala, escala); dibujar(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  return t;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function panelPlano(tex, w, h, transp = false) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: transp, toneMapped: false }));
  m.matrixAutoUpdate = false; return m;
}
function serie(rnd, n, base = 0.5, amp = 0.35) { const a = []; let v = base; for (let i = 0; i < n; i++) { v += (rnd() - 0.5) * amp * 0.6; v = Math.max(0.12, Math.min(0.92, v)); a.push(v); } return a; }
function grafica(g, x, y, w, h, rnd, col = '#4ADE80', barras = true) {
  const s = serie(rnd, 26);
  g.strokeStyle = col; g.lineWidth = 3; g.beginPath();
  s.forEach((v, i) => { const px = x + (i / (s.length - 1)) * w * (barras ? 0.62 : 1), py = y + h - v * h; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
  if (barras) { const b = serie(rnd, 9, 0.6, 0.8); b.forEach((v, i) => { g.fillStyle = i % 3 === 2 ? '#60A5FA' : '#3B82F6'; const bw = w * 0.3 / 9; g.fillRect(x + w * 0.68 + i * bw, y + h - v * h, bw * 0.7, v * h); }); }
}

const conteo = { trabajando: 0, esperando: 0, error: 0, descansando: 0 };
bots.forEach((b) => conteo[b.est]++);
const limite = Number.isFinite(+datos.limiteSemanal) ? Math.max(0, Math.min(100, +datos.limiteSemanal)) : null;

function texRotulo(d, noche) {
  return lienzo(1024, 200, (g, w, h) => {
    g.font = `700 104px ${FUENTE}`; g.fillStyle = noche ? '#E9E4E0' : '#262626'; g.textBaseline = 'alphabetic';
    g.fillText(d.nombre, 8, 120); const ancho = g.measureText(d.nombre).width;
    g.font = `500 44px ${FUENTE}`; g.fillStyle = noche ? '#8F8A86' : '#9A928D'; g.fillText('Planta ' + d.planta, ancho + 40, 150);
  });
}

// ---------- Sombras suaves horneadas (manchas en el suelo, sin shadow map) ----------
const TEX_SOMBRA = lienzo(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 63); r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.5, 'rgba(0,0,0,.5)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
TEX_SOMBRA.colorSpace = THREE.NoColorSpace;
const MAT_SOMBRA = new THREE.MeshBasicMaterial({ map: TEX_SOMBRA, color: '#3A2418', transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
let S = [];
function sombra(x, z, w, d, a = 0.22, y = 0, ry = 0) { S.push([x, y, z, w, d, a, ry]); }
const PLANO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function mallaSombras(lista) {
  if (!lista.length) return null;
  const gs = lista.map(([x, y, z, w, d, a, ry]) => {
    const g = PLANO.clone(); g.applyMatrix4(mat4(x - 0.25, y + 0.015, z - 0.18, w, 1, d, ry));
    return g;
  });
  const m = new THREE.Mesh(mergeGeometries(gs), MAT_SOMBRA); m.renderOrder = 1; m.matrixAutoUpdate = false; m.updateMatrix();
  return m;
}

// ---------- Mobiliario ----------
function planta(b, x, y, z, esc = 1, alta = false) {
  sombra(x, z, 2.2 * esc, 2.2 * esc, 0.3, y);
  b.cil(0.42 * esc, 0.8 * esc, x, y + 0.4 * esc, z, C.maceta);
  const r = semilla(x * 7 + z);
  const yy = y + 0.8 * esc;
  b.esf(0.62 * esc, x, yy + 0.7 * esc, z, C.hoja);
  b.esf(0.5 * esc, x + 0.35 * esc, yy + 0.35 * esc, z + 0.2 * esc, C.hoja2);
  b.esf(0.5 * esc, x - 0.32 * esc, yy + 0.42 * esc, z - 0.12 * esc, C.hoja2);
  b.esf(0.46 * esc, x + 0.05 * esc, yy + 1.2 * esc + r() * 0.1, z - 0.05 * esc, C.hoja);
  if (alta) b.esf(0.42 * esc, x - 0.1 * esc, yy + 1.65 * esc, z + 0.1 * esc, C.hoja2);
}
function arbol(b, x, y, z, r = 1.7) {
  sombra(x - 0.6, z - 0.4, r * 2.6, r * 2.6, 0.28, y);
  b.cil(0.16, 2.6, x, y + 1.3, z, '#B9A89C');
  b.esf(r, x, y + 2.6 + r * 0.8, z, '#8DCB7E');
}
function silla(b, x, y, z, ry = 0, col = C.silla) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
  sombra(x, z, 1.6, 1.6, 0.3, y);
  b.cil(0.45, 0.06, x, y + 0.08, z, '#2A2F3A', true);
  b.cil(0.06, 0.75, x, y + 0.5, z, '#3A404C', true);
  b.caja(0.95, 0.16, 0.9, x, y + 0.95, z, col, ry);
  const [bx, bz] = P(0, 0.44);
  b.caja(0.95, 0.95, 0.13, bx, y + 1.5, bz, col, ry);
}
function monitor(b, p, x, y, z, ry, tono, k) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
  b.caja(0.42, 0.04, 0.3, x, y + 0.02, z, C.negro, ry);
  b.caja(0.07, 0.45, 0.07, x, y + 0.25, z, C.negro, ry);
  const [mx, mz] = P(0, 0.02);
  b.caja(1.35, 0.86, 0.08, mx, y + 0.85, mz, C.negro, ry);
  const [sx, sz] = P(0, 0.065);
  const fondo = tono === 'verde' ? '#E7F7EC' : tono === 'azul' ? '#E3EEFF' : '#F4F6F8';
  p.caja(1.23, 0.74, 0.01, sx, y + 0.85, sz, fondo, ry);
  const lin = tono === 'verde' ? '#86D39C' : '#9DB4D8';
  for (let i = 0; i < 4; i++) { const w = 0.85 - ((i + k) % 3) * 0.22; const [lx, lz] = P(-0.48 + w / 2, 0.072); p.caja(w, 0.055, 0.01, lx, y + 1.08 - i * 0.14, lz, lin, ry); }
  const [kx, kz] = P(0, 0.62);
  b.caja(0.95, 0.04, 0.32, kx, y + 0.02, kz, '#D9DDE3', ry);
  const [tx, tz] = P(0.85, 0.45);
  b.cil(0.09, 0.2, tx, y + 0.1, tz, ['#22C55E', '#3B82F6', '#F59E0B', '#EF4444'][k % 4]);
}
// Isla de mesas a lo largo de X. Devuelve los asientos.
function isla(b, p, x0, z0, n, oscuro = false) {
  const paso = 2.6, L = n * paso, cx = x0 + L / 2, top = 1.45;
  sombra(cx, z0, L + 1.2, 3.0, 0.26);
  b.caja(L, 0.1, 1.9, cx, top - 0.05, z0, oscuro ? '#20242C' : C.mesa);
  b.caja(0.08, top - 0.1, 1.7, x0 + 0.12, (top - 0.1) / 2, z0, C.pata);
  b.caja(0.08, top - 0.1, 1.7, x0 + L - 0.12, (top - 0.1) / 2, z0, C.pata);
  b.caja(L - 0.3, 0.75, 0.05, cx, top - 0.5, z0 - 0.75, C.sep);
  const asientos = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + paso * (i + 0.5);
    monitor(b, p, x, top, z0 - 0.45, 0, i % 3 === 1 ? 'verde' : 'azul', i);
    silla(b, x, 0, z0 + 1.55, 0, oscuro ? C.negro : C.silla);
    asientos.push({ x, z: z0 + 1.6 });
  }
  return asientos;
}
function mesaRedonda(b, p, x, z, k) {
  sombra(x, z, 3.6, 3.6, 0.24);
  b.cil(1.35, 0.12, x, 1.42, z, '#E8A5B4');
  b.cil(0.1, 1.3, x, 0.7, z, '#9A8F8A');
  b.cil(0.55, 0.06, x, 0.05, z, '#B48B95');
  b.caja(0.9, 0.05, 0.6, x - 0.2, 1.5, z - 0.3, C.negro, 0.3);
  p.caja(0.8, 0.5, 0.03, x - 0.32, 1.8, z - 0.58, k % 2 ? '#E3EEFF' : '#E7F7EC', 0.3);
  b.caja(0.85, 0.55, 0.05, x - 0.33, 1.8, z - 0.62, C.negro, 0.3);
  b.caja(0.5, 0.04, 0.35, x + 0.6, 1.5, z + 0.3, k % 2 ? '#3B82F6' : '#EF4444', -0.4);
  const a1 = { x: x + 1.2, z: z + 1.25 }, a2 = { x: x - 1.55, z: z + 0.7 };
  silla(b, a1.x, 0, a1.z, Math.atan2(a1.x - x, a1.z - z), '#2E3549');
  silla(b, a2.x, 0, a2.z, Math.atan2(a2.x - x, a2.z - z), '#2E3549');
  return [a1, a2];
}
function libreria(b, x0, x1, z, y, alto, rnd, ejeX = true) {
  const largo = x1 - x0, cols = Math.round(largo / 1.6), baldas = Math.round(alto / 1.1);
  const COL = ['#2E4A7D', '#7A2E3B', '#2F5D46', '#C9A227', '#3E3A6B', '#8C4A2F', '#1F2937', '#B45309', '#4B5563', '#9F1239'];
  const pos = (u, w, h, d, yy, col) => ejeX ? b.caja(w, h, d, x0 + u, yy, z, col) : b.caja(d, h, w, z, yy, x0 + u, col);
  if (ejeX) sombra(x0 + largo / 2, z + 0.4, largo + 1, 2.4, 0.26, y); else sombra(z + 0.4, x0 + largo / 2, 2.4, largo + 1, 0.26, y);
  pos(largo / 2, largo, alto, 1.0, y + alto / 2, '#F2ECE8');
  for (let c = 0; c < cols; c++) for (let f = 0; f < baldas; f++) {
    let u = c * (largo / cols) + 0.12; const fin = (c + 1) * (largo / cols) - 0.1;
    while (u < fin - 0.1) {
      const w = 0.1 + rnd() * 0.08; const hh = 0.55 + rnd() * 0.35;
      if (rnd() > 0.12) { const yy = y + f * (alto / baldas) + 0.1 + hh / 2; ejeX ? b.caja(w, hh, 0.7, x0 + u + w / 2, yy, z + 0.2, COL[(rnd() * COL.length) | 0]) : b.caja(0.7, hh, w, z + 0.2, yy, x0 + u + w / 2, COL[(rnd() * COL.length) | 0]); }
      u += w + 0.015;
    }
  }
}
function sofa(b, x, z, ry, col) {
  const c = Math.cos(ry), s = Math.sin(ry), P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
  sombra(x, z, 2.6, 2.4, 0.26, 0, ry);
  b.caja(1.5, 0.55, 1.4, x, 0.32, z, col, ry);
  const [bx, bz] = P(0, -0.6); b.caja(1.5, 1.2, 0.35, bx, 0.75, bz, col, ry);
  const [l1x, l1z] = P(-0.7, 0); b.caja(0.25, 0.85, 1.4, l1x, 0.5, l1z, col, ry);
  const [l2x, l2z] = P(0.7, 0); b.caja(0.25, 0.85, 1.4, l2x, 0.5, l2z, col, ry);
}
function reloj(b, x, y, z) { // en la pared izquierda (mira a +X)
  b.add(G.cil, '#2A2A2A', mat4(x + 0.03, y, z, 0.72, 0.06, 0.72, 0, 0, Math.PI / 2));
  b.add(G.cil, '#FBFBFB', mat4(x + 0.07, y, z, 0.64, 0.05, 0.64, 0, 0, Math.PI / 2));
  b.add(G.box, '#222', mat4(x + 0.11, y + 0.18, z + 0.05, 0.02, 0.4, 0.05, 0, -0.3));
  b.add(G.box, '#222', mat4(x + 0.11, y - 0.05, z + 0.18, 0.02, 0.05, 0.42, 0, 0.5));
}
function notas(b, x0, y0, z, cols, filas, rnd, enPared = 'der') {
  const COL = ['#3B82F6', '#22C55E', '#6366F1', '#86EFAC', '#2563EB', '#A3E635'];
  for (let i = 0; i < cols; i++) for (let j = 0; j < filas; j++) {
    const c = COL[(rnd() * COL.length) | 0];
    if (enPared === 'der') b.caja(0.62, 0.62, 0.04, x0 + i * 0.85, y0 - j * 0.85, z, c);
    else b.caja(0.04, 0.62, 0.62, z, y0 - j * 0.85, x0 + i * 0.85, c);
  }
}
function marcoAscensor(b, x, z, alto) {
  const t = 0.14, s = 2.6;
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.caja(t, alto, t, x + dx * s / 2, alto / 2, z + dz * s / 2, '#F7F2EF');
  b.caja(s + t, t, t, x, alto, z - s / 2, '#F7F2EF'); b.caja(s + t, t, t, x, alto, z + s / 2, '#F7F2EF');
  b.caja(t, t, s, x - s / 2, alto, z, '#F7F2EF'); b.caja(t, t, s, x + s / 2, alto, z, '#F7F2EF');
}

// ---------- Construcción de cada planta ----------
const plantas = [];
function construirPlanta(d) {
  const L = d.i * H;
  const grupo = new THREE.Group(); grupo.position.y = L;
  const interior = new THREE.Group(); const casco = new THREE.Group(); const fachada = new THREE.Group();
  grupo.add(interior, casco, fachada);
  const rnd = semilla(d.id + d.planta);
  const b = new Lote(), p = new Lote(), cas = new Lote(), fac = new Lote(), vid = new Lote();
  S = [];
  sombra(-W / 2 + 0.5, 0, 2.2, D + 3, 0.2); sombra(0, -D / 2 + 0.5, W + 3, 2.2, 0.2);
  // Losa y borde
  cas.caja(W, LOSA, D, 0, -LOSA / 2, 0, C.suelo);
  cas.caja(W + 0.02, 0.12, 0.02, 0, -0.06, D / 2 + 0.01, C.borde);
  // Paredes del fondo
  const alto = H - LOSA;
  b.caja(0.45, alto, D + 0.45, -W / 2 - 0.225, alto / 2, -0.225, C.pared);
  b.caja(W, alto, 0.45, 0, alto / 2, -D / 2 - 0.225, C.pared);
  b.caja(0.06, 0.18, D, -W / 2 + 0.03, 0.09, 0, '#E7DCD5');
  b.caja(W, 0.18, 0.06, 0, 0.09, -D / 2 + 0.03, '#E7DCD5');
  // Fachada (se ve en las plantas de abajo)
  const paso = 1.75;
  for (let z = -D / 2; z < D / 2 - 0.01; z += paso) {
    fac.caja(0.12, alto, paso - 0.22, W / 2 - 0.02, alto / 2, z + paso / 2, C.cristal);
    fac.caja(0.26, alto, 0.22, W / 2 + 0.02, alto / 2, z, C.marco);
  }
  for (let x = -W / 2; x < W / 2 - 0.01; x += paso) {
    fac.caja(paso - 0.22, alto, 0.12, x + paso / 2, alto / 2, D / 2 - 0.02, C.cristal);
    fac.caja(0.22, alto, 0.26, x, alto / 2, D / 2 + 0.02, C.marco);
  }
  fac.caja(0.3, alto, 0.3, W / 2, alto / 2, D / 2, C.marco);
  // Barandilla de cristal en el frente derecho
  for (let z = -D / 2 + 1; z <= D / 2 - 0.5; z += 2.5) b.caja(0.08, 1.2, 0.08, W / 2 - 0.25, 0.6, z, '#F2EEEB');
  b.caja(0.1, 0.08, D - 1, W / 2 - 0.25, 1.2, 0.25, '#F2EEEB');
  vid.caja(0.04, 1.1, D - 1, W / 2 - 0.25, 0.6, 0.25, '#fff');
  for (let x = 6; x <= W / 2 - 0.25; x += 2.5) b.caja(0.08, 1.2, 0.08, x, 0.6, D / 2 - 0.25, '#F2EEEB');
  b.caja(W / 2 - 6, 0.08, 0.1, 6 + (W / 2 - 6) / 2, 1.2, D / 2 - 0.25, '#F2EEEB');
  vid.caja(W / 2 - 6, 1.1, 0.04, 6 + (W / 2 - 6) / 2, 0.6, D / 2 - 0.25, '#fff');

  // Mobiliario por decoración
  let asientos = [];
  const n = Math.max(d.bots.length + 2, 6);
  const decor = d.decor;
  reloj(b, -W / 2, 4.6, -6);
  const texs = [];
  const enParedDer = (tex, w, h, x, y) => { const m = panelPlano(tex, w, h); m.position.set(x, y, -D / 2 + 0.1); m.updateMatrix(); interior.add(m); b.caja(w + 0.18, h + 0.18, 0.08, x, y, -D / 2 + 0.04, C.negro); };
  if (decor === 'contenido') {
    const filas = Math.ceil(n / 4);
    for (let f = 0; f < filas; f++) asientos.push(...isla(b, p, -9.5 + (f % 2) * 1.3, -4.5 + f * 5.2, Math.min(4, n - f * 4)));
    b.caja(1.6, 1.1, 5.5, -W / 2 + 0.85, 0.55, -6.2, '#F1EAE6');
    b.caja(0.9, 0.9, 0.9, -W / 2 + 0.9, 1.55, -5, C.negro);
    b.cil(0.08, 0.2, -W / 2 + 0.9, 1.2, -6.6, '#3B82F6'); b.cil(0.08, 0.2, -W / 2 + 0.9, 1.2, -6.9, '#22C55E');
    planta(b, -W / 2 + 1, 1.1, -8.8, 1.4, true);
    planta(b, 1.5, 0, -D / 2 + 1.2, 1.15, true);
    const t = lienzo(768, 420, (g, w, h) => {
      g.fillStyle = '#121418'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#9CA3AF'; g.font = `600 26px ${FUENTE}`; g.fillText('BOTS TRABAJANDO', 34, 54);
      g.fillStyle = '#fff'; g.font = `700 64px ${FUENTE}`; g.fillText(String(conteo.trabajando), 34, 124);
      grafica(g, 34, 170, w - 68, h - 210, rnd);
    });
    enParedDer(t, 5.2, 2.85, 4.2, 4.1);
    notas(b, 9.2, 4.8, -D / 2 + 0.05, 4, 3, rnd);
    for (const [x, z] of [[2.5, 7.5], [4.4, 8.2]]) sombra(x, z, 2.6, 2.2, 0.3);
    sombra(-W / 2 + 1.1, -6.2, 2.2, 6.2, 0.24); sombra(8.4, 1, 3, 2.2, 0.2);
    for (const [x, z] of [[2.5, 7.5], [4.4, 8.2]]) b.add(new RoundedBoxGeometry(1.6, 0.8, 1.2, 3, 0.18), C.negro, mat4(x, 0.4, z, 1, 1, 1, 0.2));
    sofa(b, 10.5, 1, -Math.PI / 2, '#E9E3DF'); b.caja(2.2, 0.5, 1.4, 8.4, 0.25, 1, '#DCD5D1'); b.caja(0.8, 0.06, 0.5, 8.3, 0.53, 1.1, '#6B8BD6');
    libreria(b, -7, -3, -D / 2 + 0.55, 0, 1.6, rnd);
  } else if (decor === 'investigacion') {
    const pos = [[-9, -5.5], [-3.5, -6], [-8.5, 0], [-3, -0.5], [-7, 5.5], [-1.5, 5]];
    const mesas = Math.ceil(n / 2);
    for (let i = 0; i < mesas; i++) { const [x, z] = pos[i % pos.length]; asientos.push(...mesaRedonda(b, p, x + (i >= 6 ? 5 : 0), z + (i >= 6 ? 3 : 0), i)); }
    libreria(b, 0, 9.5, -D / 2 + 0.55, 0, 4.2, rnd);
    libreria(b, -8.5, -2.5, -W / 2 + 0.55, 0, 3.3, rnd, false);
    const t = lienzo(512, 360, (g, w, h) => {
      g.fillStyle = '#1F3A33'; g.fillRect(0, 0, w, h); g.fillStyle = '#E8F0EA'; g.font = `500 38px "Chalkboard SE","Comic Sans MS",${FUENTE}`;
      ['Σ bots = ' + bots.length, 'x² + y² = r²', 'f(t) → 19:00', 'Δ ideas ≥ 0'].forEach((s, i) => g.fillText(s, 34, 76 + i * 74));
    });
    enParedDer(t, 3.4, 2.4, 11.8, 3.6);
    b.caja(6.5, 0.04, 5.5, 8.5, 0.02, 5.5, '#C2412D');
    for (const [x, z, r] of [[7, 4.5, 0.6], [10.2, 6.5, -2.3]]) sofa(b, x, z, r, '#1F5A43');
    b.cil(0.06, 1.6, 3.2, 0.8, 8, '#6B7280', true); b.cil(0.35, 0.05, 3.2, 0.03, 8, '#6B7280'); b.esf(0.6, 3.2, 2.2, 8, '#3B82F6');
    planta(b, 0.2, 0, 8.3, 1, true); planta(b, -12.6, 0, 8, 1.2, true); planta(b, 12.8, 0, -3, 1.2, true);
    b.cil(1, 0.05, -12, 0.03, -7.5, '#E3D3C9');
  } else if (decor === 'ventas') {
    const filas = Math.ceil(n / 4);
    for (let f = 0; f < filas; f++) asientos.push(...isla(b, p, -11 + f * 1.0, -6 + f * 4.6, Math.min(4, n - f * 4)));
    const t = lienzo(1200, 420, (g, w, h) => {
      g.fillStyle = '#121418'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#9CA3AF'; g.font = `600 30px ${FUENTE}`; g.fillText('ESTA SEMANA', 40, 60);
      const blq = [[conteo.trabajando, 'trabajando', '#3B82F6'], [bots.length, 'bots en total', '#22C55E'], [limite == null ? '–' : Math.round(limite) + '%', 'límite usado', '#8B5CF6']];
      blq.forEach(([v, et, col], i) => {
        const x = 40 + i * 390; g.fillStyle = '#fff'; g.font = `700 120px ${FUENTE}`; g.fillText(String(v), x, 210);
        g.fillStyle = '#D1D5DB'; g.font = `500 38px ${FUENTE}`; g.fillText(et, x, 270);
        g.fillStyle = '#2A2F3A'; g.fillRect(x, 310, 320, 14); g.fillStyle = col; g.fillRect(x, 310, 120 + i * 60, 14);
      });
    });
    enParedDer(t, 9, 3.15, 4.5, 4);
    sombra(8, 6.5, 5.4, 3.6, 0.24); sombra(-W / 2 + 1.1, -4, 2.2, 5.2, 0.24);
    b.caja(4.2, 0.12, 2.4, 8, 1.25, 6.5, '#1F7A4D'); b.caja(0.04, 0.25, 2.4, 8, 1.42, 6.5, '#F5F5F5');
    for (const [dx, dz] of [[-1.7, -0.9], [1.7, -0.9], [-1.7, 0.9], [1.7, 0.9]]) b.caja(0.1, 1.2, 0.1, 8 + dx, 0.6, 6.5 + dz, C.negro);
    b.cil(0.06, 3, 12.2, 1.5, -4, '#1E3A8A', true); b.cil(0.4, 0.06, 12.2, 0.03, -4, '#1E3A8A'); b.add(new THREE.ConeGeometry(0.45, 0.6, 14), '#1E3A8A', mat4(12.2, 3.1, -4, 1, 1, 1));
    b.caja(0.05, 1.8, 3, -W / 2 + 0.06, 3.6, 1.5, '#FFFFFF');
    for (let i = 0; i < 5; i++) b.caja(0.05, 0.15, 0.9 + rnd() * 1.6, -W / 2 + 0.1, 4.2 - i * 0.28, 1.0 + (0.9 + rnd()) * 0.2, i % 2 ? '#60A5FA' : '#3B82F6');
    planta(b, -12.5, 0, -8.5, 1.3, true); planta(b, 12.5, 0, 9, 1.4, true); planta(b, 12.6, 0, 2, 1.1);
    b.caja(1.6, 1.1, 4.5, -W / 2 + 0.85, 0.55, -4, '#F1EAE6'); b.caja(0.9, 0.9, 0.9, -W / 2 + 0.9, 1.55, -5, C.negro);
  } else { // operaciones
    asientos = isla(b, p, -9.5, -3.5, Math.min(n, 6), true);
    if (n > 6) asientos.push(...isla(b, p, -9.5, 2.5, n - 6, true));
    const t = lienzo(1280, 640, (g, w, h) => {
      g.fillStyle = '#0E1014'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
        const x = 16 + i * 421, y = 16 + j * 312; g.fillStyle = '#171A21'; g.fillRect(x, y, 405, 296);
        g.fillStyle = '#9CA3AF'; g.font = `600 24px ${FUENTE}`; g.fillText(['Actividad', 'Carga', 'Colas', 'Tareas', 'Rutinas', 'Avisos'][i + j * 3], x + 20, y + 40);
        if ((i + j) % 2) grafica(g, x + 20, y + 70, 365, 200, rnd, '#4ADE80', false);
        else { const s = serie(rnd, 14, 0.6, 0.9); s.forEach((v, k) => { g.fillStyle = (i === 2) ? '#60A5FA' : '#4ADE80'; g.fillRect(x + 22 + k * 26, y + 270 - v * 190, 17, v * 190); }); }
      }
    });
    enParedDer(t, 8, 4, 2.5, 4);
    for (let i = 0; i < 5; i++) {
      const x = 7.3 + i * 1.25;
      sombra(x, -1, 2, 2.8, 0.3); sombra(x, 2.2, 2, 2.8, 0.3);
      b.caja(1.15, 3.4, 1.6, x, 1.7, -1, '#111318');
      for (let k = 0; k < 12; k++) p.caja(0.12, 0.05, 0.02, x - 0.35 + (k % 2) * 0.12, 0.45 + k * 0.24, -0.19, k % 5 === 0 ? '#60A5FA' : '#34D399');
      b.caja(1.15, 3.4, 1.6, x, 1.7, 2.2, '#111318');
      for (let k = 0; k < 12; k++) p.caja(0.12, 0.05, 0.02, x - 0.35 + (k % 2) * 0.12, 0.45 + k * 0.24, 3.01, k % 4 === 0 ? '#F87171' : '#34D399');
    }
    b.cil(0.9, 0.08, 2.5, 1.6, 6.5, '#F4F1EE'); b.cil(0.08, 1.6, 2.5, 0.8, 6.5, '#2A2F3A', true); b.cil(0.45, 0.05, 2.5, 0.03, 6.5, '#2A2F3A');
    b.caja(1.6, 0.9, 1, 5.5, 0.45, 8.6, C.negro); sombra(5.5, 8.6, 2.6, 2, 0.28); sombra(2.5, 6.5, 2.6, 2.6, 0.22); sombra(-W / 2 + 1.1, -6.5, 2.2, 5.6, 0.24);
    arbol(b, -11.5, 0, 7.5, 1.8); arbol(b, 4, 0, -D / 2 + 2, 1.5);
    b.caja(1.6, 1.1, 5, -W / 2 + 0.85, 0.55, -6.5, '#F1EAE6'); b.caja(0.9, 0.9, 0.9, -W / 2 + 0.9, 1.55, -6, C.negro);
    b.caja(0.05, 1.8, 3.2, -W / 2 + 0.06, 3.8, 0.5, '#FFFFFF'); notas(b, -0.5, 4.3, -W / 2 + 0.1, 4, 2, rnd, 'izq');
  }
  marcoAscensor(b, W / 2 - 2.2, D / 2 - 2.4, alto);

  // Rótulo pintado en la pared derecha
  const rot = { dia: texRotulo(d, false), noche: null };
  const mr = panelPlano(rot.dia, 8.2, 1.6, true); mr.position.set(-6.4, alto - 2.1, -D / 2 + 0.03); mr.updateMatrix(); interior.add(mr);

  const mInt = b.malla(MAT.fijo, false, false); interior.add(mInt);
  const mSom = mallaSombras(S); if (mSom) interior.add(mSom);
  const mPan = p.malla(MAT.pantalla, false, false); if (mPan) interior.add(mPan);
  const mVid = vid.malla(MAT.vidrio, false, false); mVid.renderOrder = 2; interior.add(mVid);
  casco.add(cas.malla(MAT.fijo, false, false));
  fachada.add(fac.malla(MAT.fijo, false, false));
  scene.add(grupo);
  const pl = { d, L, grupo, interior, casco, fachada, asientos, rot, rotMesh: mr, avatares: [] };
  plantas.push(pl);
  return pl;
}
// sótano oscuro para la planta 1
const sotano = new Lote();
sotano.caja(W, H * 1.5, 0.4, 0, -H * 0.75 - LOSA, D / 2 - 0.2, '#D9CEC7'); sotano.caja(0.4, H * 1.5, D, W / 2 - 0.2, -H * 0.75 - LOSA, 0, '#D9CEC7');
for (let x = -W / 2 + 1; x < W / 2; x += 1.75) sotano.caja(1.4, H * 1.2, 0.1, x + 0.6, -H * 0.75, D / 2 + 0.02, C.cristal);
for (let z = -D / 2 + 1; z < D / 2; z += 1.75) sotano.caja(0.1, H * 1.2, 1.4, W / 2 + 0.02, -H * 0.75, z + 0.6, C.cristal);
const mSotano = sotano.malla(MAT.fijo, false, false); scene.add(mSotano);

deps.forEach(construirPlanta);

// ---------- Avatares ----------
const FORMAS = ['esfera', 'cubo', 'estrella', 'capsula', 'piramide', 'mora', 'globo', 'cilindro'];
function geoAvatar(forma, col, col2, gafas) {
  const b = new Lote(); let R = 0.55;
  if (forma === 'esfera' || forma === 'globo') {
    const g = G.esfB.clone().scale(0.58, 0.58, 0.58).toNonIndexed();
    const pos = g.attributes.position, c1 = new THREE.Color(col), c2 = new THREE.Color(forma === 'globo' ? '#4ADE80' : col2), a = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const v = Math.sin(x * 7.1 + y * 3.3) + Math.sin(z * 6.3 - y * 5.2) + Math.sin((x + z) * 4.7);
      const c = v > 1.0 ? c2 : c1; a.set([c.r, c.g, c.b], i * 3);
    }
    g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); b.partes.push(g); R = 0.58;
  } else if (forma === 'cubo') { b.add(new RoundedBoxGeometry(1, 1, 1, 3, 0.2), col); R = 0.5; }
  else if (forma === 'estrella') {
    const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.3 : 0.66, a = Math.PI / 2 + i * Math.PI / 5; const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? s.lineTo(x, y) : s.moveTo(x, y); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.07, bevelSegments: 2 }); g.translate(0, 0, -0.11);
    b.add(g, col); R = 0.24;
  } else if (forma === 'capsula') { b.add(new THREE.CapsuleGeometry(0.42, 0.45, 6, 16), col); R = 0.42; }
  else if (forma === 'piramide') { b.add(new THREE.ConeGeometry(0.62, 1.15, 4), col, mat4(0, 0, 0, 1, 1, 1, Math.PI / 4)); R = 0.27; }
  else if (forma === 'mora') { for (const [x, y, z, r] of [[0, 0.2, 0, 0.36], [0.26, -0.05, 0.12, 0.3], [-0.25, -0.02, 0.1, 0.32], [0, -0.25, 0.18, 0.3], [0.05, 0.05, 0.3, 0.3], [0, 0.42, -0.05, 0.25]]) b.esf(r, x, y, z, col); R = 0.56; }
  else { b.add(G.cil, col, mat4(0, 0, 0, 0.45, 1.0, 0.45)); R = 0.45; }
  const ey = forma === 'piramide' ? -0.05 : 0.08;
  b.esf(0.07, -0.15, ey, R + 0.03, '#111'); b.esf(0.07, 0.15, ey, R + 0.03, '#111');
  if (gafas) {
    const aro = new THREE.TorusGeometry(0.13, 0.025, 6, 18);
    b.add(aro, '#111', mat4(-0.16, ey, R + 0.07, 1, 1, 1)); b.add(aro, '#111', mat4(0.16, ey, R + 0.07, 1, 1, 1));
    b.caja(0.08, 0.025, 0.025, 0, ey + 0.02, R + 0.07, '#111');
  }
  const m = b.malla(MAT.avatar, false, false);
  m.matrixAutoUpdate = true;
  return m;
}

// Sprites: insignias (compartidas por estado) y bocadillos (uno por bot)
function texInsignia(tipo) {
  return lienzo(128, 128, (g) => {
    g.shadowColor = 'rgba(0,0,0,.16)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 60, 46, 0, 7); g.fill(); g.shadowColor = 'transparent';
    const col = { trab: '#4ADE80', hecho: '#3B82F6', espera: '#F59E0B', error: '#EF4444', zzz: '#D4D4D4' }[tipo];
    g.fillStyle = col; g.beginPath(); g.arc(64, 60, 36, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    if (tipo === 'trab') { for (const x of [46, 64, 82]) { g.beginPath(); g.arc(x, 60, 6, 0, 7); g.fill(); } }
    else if (tipo === 'hecho') { g.lineWidth = 9; g.beginPath(); g.moveTo(46, 61); g.lineTo(58, 73); g.lineTo(83, 48); g.stroke(); }
    else if (tipo === 'error') { g.fillRect(59, 36, 10, 30); g.beginPath(); g.arc(64, 78, 6, 0, 7); g.fill(); }
    else if (tipo === 'zzz') { g.fillStyle = '#525252'; g.font = `800 30px ${FUENTE}`; g.fillText('z', 44, 76); g.font = `800 24px ${FUENTE}`; g.fillText('z', 64, 62); g.font = `800 18px ${FUENTE}`; g.fillText('z', 80, 50); }
    else { // mano
      rr(g, 50, 54, 30, 26, 9); g.fill();
      [[50, 34], [58, 29], [66, 30], [74, 36]].forEach(([x, y]) => { rr(g, x, y, 7, 30, 3.5); g.fill(); });
      g.save(); g.translate(78, 66); g.rotate(-0.7); rr(g, -3, -16, 7, 22, 3.5); g.fill(); g.restore();
    }
  });
}
const INS = {}; for (const t of ['trab', 'hecho', 'espera', 'error', 'zzz']) INS[t] = new THREE.SpriteMaterial({ map: texInsignia(t), depthTest: false, depthWrite: false, transparent: true });
const insigniaDe = (b) => b.est === 'esperando' ? 'espera' : b.est === 'error' ? 'error' : b.est === 'descansando' ? 'zzz' : b.hecho ? 'hecho' : 'trab';
function spriteBocadillo(texto) {
  const pad = 30, fs = 42, alto = 118;
  const medir = document.createElement('canvas').getContext('2d'); medir.font = `500 ${fs}px ${FUENTE}`;
  const ancho = Math.min(980, Math.ceil(medir.measureText(texto).width) + pad * 2 + 24);
  const t = lienzo(ancho, alto + 28, (g, w) => {
    g.shadowColor = 'rgba(0,0,0,.12)'; g.shadowBlur = 14; g.shadowOffsetY = 4;
    g.fillStyle = 'rgba(255,255,255,.97)'; rr(g, 12, 8, w - 24, alto - 18, 26); g.fill();
    g.beginPath(); g.moveTo(w / 2 - 16, alto - 12); g.lineTo(w / 2, alto + 6); g.lineTo(w / 2 + 16, alto - 12); g.fill();
    g.shadowColor = 'transparent'; g.fillStyle = '#262626'; g.font = `500 ${fs}px ${FUENTE}`; g.textBaseline = 'middle';
    let s = texto; while (g.measureText(s).width > w - pad * 2 - 24 && s.length > 4) s = s.slice(0, -2); if (s !== texto) s = s.trimEnd() + '…';
    g.fillText(s, pad + 12, 8 + (alto - 18) / 2 + 2);
  });
  const m = new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, opacity: 0 });
  const sp = new THREE.Sprite(m); const h = 0.95; sp.scale.set(h * (ancho / (alto + 28)), h, 1); sp.center.set(0.5, 0.02); sp.renderOrder = 11; sp.visible = false;
  return sp;
}

const avatares = [];
for (const pl of plantas) {
  pl.d.bots.forEach((b, k) => {
    const as = pl.asientos[k] || { x: -6 + k * 2, z: 7 };
    const forma = FORMAS[(k + pl.d.i * 3) % FORMAS.length];
    const m = geoAvatar(forma, b.color, pl.d.pal[(k + 2) % pl.d.pal.length], (k + pl.d.i) % 3 === 1);
    const y0 = 2.05;
    m.position.set(as.x, y0, as.z); m.rotation.y = AZ0;
    if (b.est === 'descansando') { m.rotation.z = 0.18; m.position.y = y0 - 0.12; }
    m.userData.bot = b;
    const ins = new THREE.Sprite(INS[insigniaDe(b)]); ins.scale.set(0.72, 0.72, 1); ins.renderOrder = 10; ins.position.set(as.x + 0.1, y0 + 1.05, as.z);
    const boc = spriteBocadillo(b.actividad || ESTADO_TXT[b.est]); boc.position.set(as.x, y0 + 1.5, as.z);
    pl.interior.add(m, ins, boc);
    const av = { b, m, ins, boc, y0, fase: k * 1.7 + pl.d.i, pl, bocHasta: 0, bocOp: 0 };
    pl.avatares.push(av); avatares.push(av); b.av = av;
  });
}

// ---------- Cámara y controles ----------
const cam = { az: AZ0, el: EL0, zoom: MOVIL ? 0.95 : 1.18, t: new THREE.Vector3(CX, 1.5, CZ) };
const DIST = 80;
let mitadAlto = 11.5;
function encuadrar() {
  const a = innerWidth / innerHeight;
  mitadAlto = a < 0.8 ? 15.5 : a < 1.3 ? 13 : 11.2;
  camera.left = -mitadAlto * a; camera.right = mitadAlto * a; camera.top = mitadAlto; camera.bottom = -mitadAlto;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  pedir();
}
function colocarCamara() {
  const ce = Math.cos(cam.el);
  camera.position.set(cam.t.x + DIST * ce * Math.sin(cam.az), cam.t.y + DIST * Math.sin(cam.el), cam.t.z + DIST * ce * Math.cos(cam.az));
  camera.zoom = cam.zoom; camera.updateProjectionMatrix();
  camera.lookAt(cam.t);
}
let actual = deps.length ? deps[deps.length - 1].i : 0;
const yPlanta = (i) => i * H + 1.5;
cam.t.y = yPlanta(actual);
let anim = null;
function irAPlanta(i, dur = 1000) {
  i = Math.max(0, Math.min(deps.length - 1, i));
  if (i === actual && !anim) { pintarDerecha(); return; }
  actual = i; ocultarMenu();
  anim = { y0: cam.t.y, y1: yPlanta(i), x0: cam.t.x, z0: cam.t.z, t0: performance.now(), dur: QUIETO ? 1 : dur };
  pintarPlantas(); pintarDerecha(); pedir(true);
}
const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

// visibilidad por planta (solo la actual y sus vecinas)
let firmaVis = '';
function visibilidad() {
  const c = (cam.t.y - 1.5) / H;
  let firma = '';
  for (const pl of plantas) {
    const k = pl.d.i;
    const vis = k <= c + 0.5 && k >= c - 3.2;
    pl.grupo.visible = vis;
    pl.interior.visible = vis && k > c - 1;
    pl.fachada.visible = vis && k < c - 0.45;
    firma += (pl.grupo.visible ? 1 : 0) + '' + (pl.interior.visible ? 1 : 0) + (pl.fachada.visible ? 1 : 0);
  }
  mSotano.visible = c < 3.2;
  firmaVis = firma;
}
function actualizarSol() {
  }

// Entrada
let activoHasta = 0, hayCambio = true;
function pedir(activo) { hayCambio = true; if (activo) activoHasta = performance.now() + 400; }
const teclas = new Set();
const punteros = new Map();
let arrastre = null, movido = 0, tour = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId); pararTour();
  punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
  movido = 0;
  arrastre = { modo: (e.button === 2 || e.shiftKey) ? 'mover' : 'girar', x: e.clientX, y: e.clientY };
  if (punteros.size === 2) arrastre = { modo: 'pellizco', d: distP(), c: centroP() };
});
const distP = () => { const [a, b] = [...punteros.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
const centroP = () => { const [a, b] = [...punteros.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
function mover(dx, dy) { // en píxeles de pantalla
  const u = (2 * mitadAlto / cam.zoom) / innerHeight;
  const r = new THREE.Vector3(Math.cos(cam.az), 0, -Math.sin(cam.az));
  const f = new THREE.Vector3(-Math.sin(cam.az), 0, -Math.cos(cam.az));
  cam.t.addScaledVector(r, -dx * u).addScaledVector(f, dy * u / Math.sin(cam.el));
  cam.t.x = Math.max(-13, Math.min(13, cam.t.x)); cam.t.z = Math.max(-10, Math.min(10, cam.t.z));
}
canvas.addEventListener('pointermove', (e) => {
  if (!punteros.has(e.pointerId)) { pasarPor(e); return; }
  const prev = punteros.get(e.pointerId); const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  punteros.set(e.pointerId, { x: e.clientX, y: e.clientY }); movido += Math.abs(dx) + Math.abs(dy);
  if (!arrastre) return;
  if (arrastre.modo === 'pellizco' && punteros.size === 2) {
    const d = distP(), c = centroP();
    cam.zoom = Math.max(0.55, Math.min(3.2, cam.zoom * d / arrastre.d));
    mover(c.x - arrastre.c.x, c.y - arrastre.c.y); arrastre.d = d; arrastre.c = c;
  } else if (arrastre.modo === 'girar') {
    cam.az = Math.max(0.12, Math.min(Math.PI / 2 - 0.12, cam.az - dx * 0.005));
    cam.el = Math.max(0.3, Math.min(1.15, cam.el + dy * 0.004));
  } else if (arrastre.modo === 'mover') mover(dx, dy);
  if (movido > 4) ocultarMenu();
  pedir(true);
});
const soltar = (e) => {
  const fueClic = punteros.size === 1 && movido < 6;
  punteros.delete(e.pointerId);
  if (fueClic) clicEscena(e);
  arrastre = punteros.size === 1 ? { modo: 'girar', ...[...punteros.values()][0] } : null;
};
canvas.addEventListener('pointerup', soltar); canvas.addEventListener('pointercancel', (e) => { punteros.delete(e.pointerId); arrastre = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); pararTour(); cam.zoom = Math.max(0.55, Math.min(3.2, cam.zoom * Math.exp(-e.deltaY * 0.0012))); ocultarMenu(); pedir(true); }, { passive: false });
addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input,textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'arrowup') { e.preventDefault(); irAPlanta(actual + 1); pararTour(); }
  else if (k === 'arrowdown') { e.preventDefault(); irAPlanta(actual - 1); pararTour(); }
  else if ('wasd'.includes(k) && k.length === 1) { teclas.add(k); pararTour(); pedir(true); }
  else if (k === 'escape') ocultarMenu();
});
addEventListener('keyup', (e) => teclas.delete(e.key.toLowerCase()));
addEventListener('blur', () => teclas.clear());
$('#zMas').onclick = () => { cam.zoom = Math.min(3.2, cam.zoom * 1.2); pedir(true); };
$('#zMenos').onclick = () => { cam.zoom = Math.max(0.55, cam.zoom / 1.2); pedir(true); };

// Selección de avatares
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
function tocado(e) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const objs = plantas[actual] ? plantas[actual].avatares.map((a) => a.m) : [];
  const hit = ray.intersectObjects(objs, false)[0];
  return hit ? hit.object.userData.bot : null;
}
let encima = null, pendienteHover = false, ultimoHover = null;
function pasarPor(e) {
  ultimoHover = e; if (pendienteHover) return; pendienteHover = true;
  requestAnimationFrame(() => {
    pendienteHover = false; const b = tocado(ultimoHover);
    canvas.style.cursor = b ? 'pointer' : 'grab';
    if (b !== encima) { encima = b; if (b) mostrarBocadillo(b, 2500); }
  });
}
function clicEscena(e) {
  const b = tocado(e);
  if (!b) { ocultarMenu(); return; }
  mostrarBocadillo(b, 4000); abrirMenu(b, e.clientX, e.clientY);
}
const menu = $('#menuBot');
function abrirMenu(b, x, y) {
  menu.replaceChildren();
  const t = el('div', 't'); t.append(el('b', '', b.nombre), el('span', '', `${ESTADO_TXT[b.est]} · ${b.actividad || ''}`)); menu.append(t);
  const bs = el('div', 'bs');
  const ver = el('button', 'bt ' + (b.url ? 'blanco' : 'negro'), 'Ver'); ver.onclick = () => { verBot(b); ocultarMenu(); }; bs.append(ver);
  if (b.url) { const a = el('a', 'bt negro', 'Abrir chat'); a.href = b.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; bs.append(a); }
  menu.append(bs); menu.hidden = false;
  const r = menu.getBoundingClientRect();
  menu.style.transform = `translate(${Math.min(innerWidth - r.width - 8, x + 12)}px, ${Math.min(innerHeight - r.height - 8, y + 12)}px)`;
}
function ocultarMenu() { menu.hidden = true; }
function verBot(b) { irAPlanta(b.dep.i); mostrarBocadillo(b, 4500); }
function mostrarBocadillo(b, ms) { if (!b.av) return; b.av.bocHasta = performance.now() + ms; pedir(); }

// Bocadillos automáticos como en el vídeo: uno nuevo cada pocos segundos en la planta actual
let rueda = 0, proxBoc = performance.now() + 1200;
function cicloBocadillos(now) {
  if (now < proxBoc) return; proxBoc = now + 2600;
  const pl = plantas[actual]; if (!pl) return;
  const cand = pl.avatares.filter((a) => a.b.est !== 'descansando'); if (!cand.length) return;
  const a = cand[rueda++ % cand.length]; a.bocHasta = now + 4200; ponerActividad(a.b);
}

// ---------- Bucle de render bajo demanda ----------
const fpsEl = $('#fps'); if (DEBUG) fpsEl.hidden = false;
let ultimo = 0, frames = 0, tFps = performance.now(), fpsMed = 0;
const stats = { frames: 0, tiempos: [] };
function bucle(now) {
  requestAnimationFrame(bucle);
  if (document.hidden) return;
  const activo = now < activoHasta || anim || teclas.size || punteros.size;
  const dprDeseado = activo ? DPR_MOVIMIENTO : DPR_NITIDO;
  if (dprDeseado !== dprActual) { aplicarDpr(dprDeseado); hayCambio = true; }
  const intervalo = activo ? 0 : (QUIETO ? Infinity : 1000 / 30);
  if (!hayCambio && now - ultimo < intervalo - 2) return;
  const dt = Math.min(0.05, (now - ultimo) / 1000); ultimo = now; hayCambio = false;
  // animación de planta
  if (anim) {
    const k = Math.min(1, (now - anim.t0) / anim.dur), e = ease(k);
    cam.t.y = anim.y0 + (anim.y1 - anim.y0) * e;
    cam.t.x = anim.x0 + (CX - anim.x0) * e; cam.t.z = anim.z0 + (CZ - anim.z0) * e;
    if (k >= 1) anim = null;
  }
  if (teclas.size) {
    const v = 600 * dt; mover((teclas.has('a') ? v : 0) - (teclas.has('d') ? v : 0), (teclas.has('w') ? v : 0) - (teclas.has('s') ? v : 0));
  }
  colocarCamara(); visibilidad();
  if (!QUIETO) cicloBocadillos(now);
  const t = now / 1000;
  const pl = plantas[actual];
  for (const p of plantas) {
    if (!p.interior.visible) continue;
    for (const a of p.avatares) {
      if (a.b.est !== 'descansando' && !QUIETO) {
        const y = a.y0 + Math.sin(t * 2.1 + a.fase) * 0.11;
        a.m.position.y = y; a.m.rotation.y = AZ0 + Math.sin(t * 1.3 + a.fase) * 0.12;
        a.ins.position.y = y + 1.05;
        a.boc.position.y = y + 1.5;
      }
      const meta = now < a.bocHasta ? 1 : 0;
      a.bocOp += (meta - a.bocOp) * Math.min(1, dt * 10);
      if (a.bocOp < 0.02 && meta === 0) { a.boc.visible = false; a.bocOp = 0; }
      else { a.boc.visible = true; a.boc.material.opacity = a.bocOp; }
    }
  }
  renderer.render(scene, camera);
  stats.frames++;
  if (DEBUG) {
    frames++;
    if (now - tFps > 500) { fpsMed = frames * 1000 / (now - tFps); frames = 0; tFps = now; const i = renderer.info; fpsEl.textContent = `${fpsMed.toFixed(0)} fps · ${i.render.calls} draw calls · ${i.render.triangles} tri · DPR ${renderer.getPixelRatio()}`; }
  }
}

// ---------- Interfaz ----------
function puntoColor(c) { const i = el('i', 'pt'); i.style.background = c; return i; }
function pintarResumen() {
  const r = $('#resumen'); r.replaceChildren();
  for (const [k, txt] of [['trabajando', 'trabajando'], ['esperando', 'esperando'], ['error', conteo.error === 1 ? 'error' : 'errores'], ['descansando', 'descansando']]) {
    const s = el('span'); s.append(puntoColor(ESTADO_COL[k]), el('b', '', String(conteo[k])), document.createTextNode(txt)); r.append(s);
  }
  if (limite != null) { const s = el('span', 'lim'); s.append(el('b', '', Math.round(limite) + '%'), document.createTextNode('límite')); r.append(s); }
}
function pintarPlantas() {
  $('#nPlantas').textContent = String(deps.length);
  const lista = $('#listaPlantas'); lista.replaceChildren();
  [...deps].reverse().forEach((d) => {
    const bt = el('button', 'planta' + (d.i === actual ? ' activa' : ''));
    const nom = el('span', 'nom'); nom.append(el('b', '', d.nombre));
    const pts = el('span', 'puntos'); d.bots.forEach((b) => { const i = el('i'); i.style.background = ESTADO_COL[b.est]; pts.append(i); }); nom.append(pts);
    const act = d.bots.filter((b) => b.est !== 'descansando').length;
    bt.append(el('span', 'num', String(d.planta)), nom, el('span', 'frac', `${act}/${d.bots.length}`));
    bt.onclick = () => { pararTour(); irAPlanta(d.i); };
    lista.append(bt);
  });
  const a = lista.querySelector('.activa'); if (a && MOVIL) a.scrollIntoView({ inline: 'center', block: 'nearest' });
}
function filaBot(b, sub, boton) {
  const f = el('div', 'fila'); const c = el('span', 'cuadro'); c.style.background = b.color;
  const t = el('div', 'txt'); t.append(el('b', '', b.nombre), el('span', 'sub', sub)); f.append(c, t);
  if (boton) f.append(boton); return f;
}
function pintarIzquierda() {
  const esp = bots.filter((b) => b.est === 'esperando' || b.est === 'error');
  $('#nEspera').textContent = String(esp.length);
  const le = $('#listaEspera'); le.replaceChildren();
  if (!esp.length) le.append(el('div', 'vacio', 'No hay nada pendiente'));
  esp.forEach((b) => {
    const btn = el('button', 'bt negro', 'Ver'); btn.onclick = () => { pararTour(); verBot(b); };
    le.append(filaBot(b, b.est === 'error' ? 'Tiene un error' : (b.pendientes > 1 ? `Necesita tu OK · ${b.pendientes}` : 'Necesita tu OK'), btn));
  });
  const ter = bots.filter((b) => b.hecho);
  $('#nTerminados').textContent = String(ter.length);
  const lt = $('#listaTerminados'); lt.replaceChildren();
  if (!ter.length) lt.append(el('div', 'vacio', 'Nada terminado todavía'));
  ter.forEach((b) => { const f = filaBot(b, b.actividad); f.style.cursor = 'pointer'; f.onclick = () => verBot(b); lt.append(f); });
  document.querySelectorAll('.plegable .cab').forEach((c) => { c.onclick = () => c.parentElement.classList.toggle('abierta'); });
}
function pintarDerecha() {
  const d = deps[actual]; if (!d) return;
  $('#derNombre').textContent = d.nombre;
  $('#derPlanta').textContent = `Planta ${d.planta} · ${d.bots.length} ${d.bots.length === 1 ? 'bot' : 'bots'}`;
  $('#derTrab').textContent = String(d.bots.filter((b) => b.est === 'trabajando').length);
  const l = $('#derLista'); l.replaceChildren();
  d.bots.forEach((b) => {
    const bt = el('button', 'bot');
    const av = el('span', 'av'); const i = el('i'); i.style.background = b.color; const em = el('em'); em.style.background = ESTADO_COL[b.est]; av.append(i, em);
    const t = el('span', 'txt'); t.append(el('b', '', b.nombre), el('span', '', `${ESTADO_TXT[b.est]} · ${b.actividad || ''}`));
    bt.append(av, t); bt.onclick = () => { mostrarBocadillo(b, 4500); ponerActividad(b); };
    l.append(bt);
  });
}
const actLista = $('#listaAct');
const ordenEst = { esperando: 0, error: 1, trabajando: 2, descansando: 3 };
function pintarActividad() {
  actLista.replaceChildren();
  [...bots].sort((a, b) => ordenEst[a.est] - ordenEst[b.est]).forEach((b) => actLista.append(filaAct(b)));
}
function filaAct(b) {
  const f = el('div', 'act'); f.dataset.bot = b.nombre;
  const t = el('div'); t.append(el('b', '', b.nombre), el('span', '', ' · ' + (b.actividad || ESTADO_TXT[b.est])));
  f.append(el('time', '', horaAct), t); return f;
}
function ponerActividad(b) {
  const prev = [...actLista.children].find((x) => x.dataset.bot === b.nombre); if (prev) prev.remove();
  actLista.prepend(filaAct(b));
}
function pintarAvisos() {
  const c = $('#avisos'); c.replaceChildren();
  bots.filter((b) => b.est === 'esperando').slice(0, 3).forEach((b) => {
    const a = el('div', 'pill aviso'); const q = el('span', 'cuadro'); q.style.background = b.color;
    const t = el('div', 'txt'); t.append(el('b', '', `${b.nombre} te necesita`), el('span', 'sub', b.pendientes > 1 ? `Necesita tu OK · ${b.pendientes} pendientes` : 'Necesita tu OK'));
    a.append(q, t);
    const ver = el('button', 'bt ' + (b.url ? 'blanco' : 'negro'), 'Ver'); ver.onclick = () => { pararTour(); verBot(b); }; a.append(ver);
    if (b.url) { const l = el('a', 'bt negro', 'Abrir chat'); l.href = b.url; l.target = '_blank'; l.rel = 'noopener noreferrer'; a.append(l); }
    c.append(a);
  });
}
function pintarLimite() {
  $('#limPct').textContent = limite == null ? '–' : `${limite.toLocaleString('es-ES', { maximumFractionDigits: 1 })}%`;
  $('#limBarra').style.width = (limite || 0) + '%';
  $('#limAct').textContent = 'Actualizado ' + horaAct;
}
function reloj1() { $('#reloj').textContent = hora(new Date()); }

// Día / noche
let noche = false;
function ponerNoche(v) {
  noche = v; document.body.classList.toggle('noche', v);
  $('#bDia').classList.toggle('on', !v); $('#bNoche').classList.toggle('on', v);
  scene.background.copy(v ? FONDO.noche : FONDO.dia);
  amb.intensity = (v ? 0.3 : 0.66) * Math.PI; amb.color.set(v ? '#AEB8FF' : '#FFEDE5');
  sol.intensity = (v ? 0.16 : 0.4) * Math.PI;
  for (const pl of plantas) {
    if (v && !pl.rot.noche) pl.rot.noche = texRotulo(pl.d, true);
    pl.rotMesh.material.map = v ? pl.rot.noche : pl.rot.dia; pl.rotMesh.material.needsUpdate = true;
  }
  document.querySelector('meta[name=theme-color]').content = v ? '#161514' : '#F3ECE7';
  pedir(true);
}
$('#derCab').onclick = () => $('#der').classList.toggle('abierto');
$('#bDia').onclick = () => ponerNoche(false);
$('#bNoche').onclick = () => ponerNoche(true);

// Tour
function pararTour() { if (!tour) return; clearInterval(tour); tour = null; $('#bTour').classList.remove('on'); }
$('#bTour').onclick = () => {
  if (tour) { pararTour(); return; }
  $('#bTour').classList.add('on');
  let i = deps.length - 1; irAPlanta(i);
  tour = setInterval(() => { i = (i - 1 + deps.length) % deps.length; irAPlanta(i); }, 5000);
};

// ---------- Arranque ----------
pintarResumen(); pintarPlantas(); pintarIzquierda(); pintarDerecha(); pintarActividad(); pintarAvisos(); pintarLimite(); reloj1();
setInterval(reloj1, 15000);
encuadrar(); colocarCamara(); visibilidad();
addEventListener('resize', encuadrar);
document.addEventListener('visibilitychange', () => pedir());
$('#cargando').hidden = true;
requestAnimationFrame(bucle);
// recarga suave si llega un data.json nuevo
setInterval(async () => {
  try { const r = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' }); const j = await r.json(); if (j.actualizado !== datos.actualizado) location.reload(); } catch {}
}, 5 * 60 * 1000);
// para medir
window.__oficina = { renderer, scene, camera, stats, irAPlanta, ponerNoche, DPR: DPR_NITIDO, pantallaDe: (n) => { const b = bots.find((x) => x.nombre === n); if (!b) return null; const v = b.av.m.getWorldPosition(new THREE.Vector3()).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; } };
