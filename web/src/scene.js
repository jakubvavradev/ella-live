import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const PAPAYA = new THREE.Color('#ff7a00'), BLACK = new THREE.Color('#0b0c0e');
const W = 6.5; // half width of the track
const NIGHT = new Set(['jeddah', 'lasvegas']), STREET = new Set(['jeddah', 'lasvegas', 'montreal']);
const LOOK = {
  day: { top: '#3f7fc4', low: '#cfdde6', hemi: ['#cfe2ff', '#4b5a3c', 1.25], sun: ['#fff1d8', 3.1], env: 0.5, off: '#3b6229', off2: '#2d5022', ground: '#3b5b2b', ground2: '#4c6836', road: '#3d4045', tree: '#3c6b34', build: '#c9cdd2', line: '#ffffff', water: '#2f7596' },
  night: { top: '#05070d', low: '#1d2738', hemi: ['#8fa6d6', '#2a2620', 0.8], sun: ['#eaf1ff', 2.5], env: 0.4, off: '#4a4d50', off2: '#3b3e42', ground: '#2b2a29', ground2: '#3a3631', road: '#3d4147', tree: '#2c4d36', build: '#4c5564', line: '#c3ccd8', water: '#0f3a55' },
};
const NOISE = `float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fine(vec2 p,float w){return mix(vn(p),.5,clamp(fwidth(p.x)+fwidth(p.y)-w,0.,1.));}`;
/** Adds code to the colour step of a standard material; \`vW\` is the world position. */
function patch(m, vary, vert, frag, uni = {}) { m.onBeforeCompile = (q) => { Object.assign(q.uniforms, uni); q.vertexShader = q.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;${vary.replace(/@/g, 'attribute')}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vec4 wp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nvW=(modelMatrix*wp).xyz;${vert}`);
  q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;${vary.replace(/@[^;]*;/g, '')}${Object.entries(uni).map(([k, v]) => `uniform ${v.value.isColor ? 'vec3' : 'float'} ${k};`).join('')}\n${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>\n${frag}`); }; m.customProgramCacheKey = () => frag; return m; }
const U = (c) => ({ value: typeof c === 'number' ? c : new THREE.Color(c) });
// The whole surface is one mesh drawn by this shader: o = metres from the centre line, s = metres from the start, k = curvature.
// Nothing lies on top of anything else, so nothing can flicker, and every edge is smoothed by its size on the screen.
const SURFACE = `
 float ao=abs(vO), aa=max(fwidth(vO),.001), as=max(fwidth(vS),.001);
 vec3 grass=mix(off2,off,fine(vW.xz*.35,1.))*(.86+.28*fine(vW.xz*3.,1.)); 
 float g=.9+.1*fine(vW.xz*9.,1.)+.12*(vn(vW.xz*.09)-.5); vec3 tar=road*g;
 float ln=clamp(vK*260.,-1.,1.)*3.6, rub=exp(-pow((vO-ln)/1.7,2.))*(.20+.16*min(1.,abs(vK)*90.)); tar*=1.-rub;
 float paint=smoothstep(W-.30-aa,W-.30+aa,ao);
 float back=len-vS, slot=floor(back/8.), side=mod(slot,2.)<.5?-3.:3., fx=mod(back,8.), lane=abs(vO-side);
 if(back<168.&&back>.5){ float box=(1.-smoothstep(1.35-aa,1.35+aa,lane))*(1.-smoothstep(.22-as*.5,.22+as*.5,abs(fx-1.))); box=max(box,(1.-smoothstep(.09,.09+aa,abs(lane-1.3)))*step(1.,fx)*step(fx,2.6)); paint=max(paint,box); }
 if(vS<1.8){ vec2 c=floor(vec2(vO+W,vS)/.6); paint=mod(c.x+c.y,2.); }
 tar=mix(tar,vec3(.86),paint*.92);
 float inside=step(0.,vO*vK), kw=smoothstep(.0045,.009,abs(vK))*mix(.75,1.5,inside), kd=ao-W; 
 float st=abs(fract(vS/4.)-.5)*4., kc=smoothstep(1.-as,1.+as,st); vec3 kerb=mix(vec3(.62,.035,.03),vec3(.85),mix(kc,.5,clamp(as*.5-.3,0.,1.)));
 vec3 run=mix(road*1.22,road*1.45,fine(vW.xz*.5,1.)); float rw=street>.5?9.:1.2+smoothstep(.003,.012,abs(vK))*4.8*(1.-inside*.7);
 vec3 outc=mix(run,grass,smoothstep(rw-aa,rw+aa,kd)); outc=mix(kerb,outc,smoothstep(kw-aa,kw+aa,kd));
 diffuseColor.rgb=mix(tar,outc,smoothstep(W-aa,W+aa,ao));`;


function floatGeo(src, m) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) { const a = src.getAttribute(k); if (!a) continue; const r = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) for (let c = 0; c < 3; c++) r[i * 3 + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(r, 3)); }
  const n = g.attributes.position.count; g.setIndex(src.index ? Array.from(src.index.array) : Array.from({ length: n }, (_, i) => i)); g.applyMatrix4(m); if (!g.attributes.normal) g.computeVertexNormals(); return g;
}
/** One merged mesh per car, painted by vertex colours. Faces +Z. paint(part, material, x,y,z) -> colour */
async function loadCar(url, paint) {
  const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
  const root = (await l.loadAsync(url)).scene; root.updateMatrixWorld(true);
  const turn = new THREE.Matrix4().makeRotationY(Math.PI / 2).premultiply(new THREE.Matrix4().makeScale(0.84, 0.84, 0.84)), list = [];
  root.traverse((o) => {
    if (!o.isMesh) return; let p = o; while (p.parent && p.parent !== root) p = p.parent;
    const g = floatGeo(o.geometry, new THREE.Matrix4().multiplyMatrices(turn, o.matrixWorld)), a = g.attributes.position, col = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) { const c = paint(p.name, o.material.name || '', a.getX(i), a.getY(i), a.getZ(i)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); list.push(g);
  });
  const g = mergeGeometries(list); g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, 0); return g;
}
const C = { tyre: new THREE.Color('#0d0d0f'), rim: new THREE.Color('#aab0b8'), carbon: new THREE.Color('#131418'), red: new THREE.Color('#c01010'), white: new THREE.Color('#ffffff'), grey: new THREE.Color('#50545c') };
const ellaPaint = (part, mat, x, y, z) => {
  if (mat.includes('tyre')) return C.tyre; if (mat.includes('Red')) return C.red; if (mat.includes('Cover') || mat.includes('Metal')) return part.includes('wheel') ? C.rim : C.grey;
  if (part === 'bodywork') return y > 0.42 - 0.05 * z && !(z < -0.1 && y < 0.62 && y > 0.3 - z * 0.12 && Math.abs(x) > 0.25) ? PAPAYA : BLACK;
  if (part === 'rear-wing') return Math.abs(x) > 0.38 && y > 0.5 ? PAPAYA : BLACK;
  if (part === 'front-wing') return Math.abs(x) > 0.66 ? PAPAYA : BLACK;
  return C.carbon;
};
const rivalPaint = (part, mat) => (mat.includes('tyre') ? C.tyre : mat.includes('Cover') || mat.includes('Metal') ? C.grey : part === 'bodywork' || /wing/.test(part) ? C.white : C.carbon);

function label(text, hot) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96; const x = c.getContext('2d', { willReadFrequently: true }); // drawn by the CPU: some phones upload GPU canvases half finished
  x.fillStyle = hot ? '#ff7a00' : 'rgba(14,16,20,.86)'; x.beginPath(); x.roundRect(28, 10, 200, 62, 12); x.fill(); x.beginPath(); x.moveTo(112, 72); x.lineTo(144, 72); x.lineTo(128, 92); x.fill();
  x.fillStyle = hot ? '#0b0c0e' : '#eef0f3'; x.font = '700 48px "Saira Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 43);
  const t = new THREE.DataTexture(new Uint8Array(x.getImageData(0, 0, 256, 96).data.buffer), 256, 96); t.flipY = true; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false, toneMapped: false })); s.scale.set(hot ? 0.16 : 0.1, hot ? 0.06 : 0.0375, 1); s.center.set(0.5, 0); s.renderOrder = hot ? 20 : 10; return s;
}

export class Scene {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.pr = Math.min(devicePixelRatio, 2);
    const s = this.s = new THREE.Scene(); s.fog = new THREE.Fog('#000', 900, 3600);
    const pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.hemi = new THREE.HemisphereLight(); const sun = this.sun = new THREE.DirectionalLight(); this.sunDir = new THREE.Vector3(-0.55, 0.74, 0.38).normalize(); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; s.add(this.hemi, sun, sun.target);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, uniforms: { top: U('#000'), low: U('#000') }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 d;uniform vec3 top,low;void main(){gl_FragColor=vec4(mix(low,top,pow(clamp(normalize(d).y*1.6,0.,1.),.6)),1.);\n#include <colorspace_fragment>\n}' })); this.sky.renderOrder = -10; this.sky.frustumCulled = false; s.add(this.sky);
    this.cam = new THREE.PerspectiveCamera(42, 1, 1, 24000); this.mode = 'heli'; this.look = new THREE.Vector3(); this.pos = new THREE.Vector3(0, 900, 900); this.orbit = { a: 0.6, e: 0.62, z: 1 };
    this.world = new THREE.Group(); s.add(this.world); this.labels = new Map(); this.pad = { b: 0, r: 0 }; this.ft = 16; this.controls(canvas);
  }
  async init() { [this.gElla, this.gRival] = await Promise.all([loadCar('models/formula.glb', ellaPaint), loadCar('models/rival.glb', rivalPaint)]);
    const m = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o });
    this.ella = new THREE.Mesh(this.gElla, m({ roughness: 0.32, metalness: 0.1 })); this.ella.visible = false; this.ella.castShadow = true; this.s.add(this.ella);
    this.rivals = new THREE.InstancedMesh(this.gRival, m({ roughness: 0.45 }), 30); this.rivals.count = 0; this.rivals.frustumCulled = false; this.rivals.castShadow = true; this.s.add(this.rivals);
    const ring = new THREE.Mesh(this.ringG = new THREE.RingGeometry(3.5, 3.8, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAPAYA, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })); ring.position.y = 0.12; this.ella.add(ring); this.ring = ring; }
  controls(el) {
    const p = new Map(); let pinch = 0;
    el.addEventListener('pointerdown', (e) => { p.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { const q = p.get(e.pointerId); if (!q) return; if (p.size === 1) { this.orbit.a -= (e.clientX - q[0]) * 0.006; this.orbit.e = Math.min(1.45, Math.max(0.12, this.orbit.e + (e.clientY - q[1]) * 0.004)); } p.set(e.pointerId, [e.clientX, e.clientY]); if (p.size === 2) { const [a, b] = [...p.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoom(pinch / d); pinch = d; } });
    const up = (e) => { p.delete(e.pointerId); pinch = 0; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  }
  zoom(f) { this.orbit.z = Math.min(2.6, Math.max(0.35, this.orbit.z * f)); }
  setTrack(t) {
    this.world.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose?.(); }); this.world.clear();
    // the source has a point every 5 m rounded to 10 cm: smooth it and put a curve through it, so corners are round
    let P = t.pts; const sm = (A) => A.map((p, i) => { const a = A[(i - 1 + A.length) % A.length], b = A[(i + 1) % A.length]; return [0, 1, 2].map((c) => (a[c] + 2 * p[c] + b[c]) / 4); }); P = sm(sm(P));
    P = P.flatMap((p, i) => { const L = P.length, a = P[(i - 1 + L) % L], b = P[(i + 1) % L], c = P[(i + 2) % L]; return [p, [0, 1, 2].map((k) => (9 * (p[k] + b[k]) - a[k] - c[k]) / 16)]; });
    this.t = { ...t, pts: P }; const n = P.length, night = NIGHT.has(t.id), street = STREET.has(t.id), K = LOOK[night ? 'night' : 'day'];
    this.cum = [0]; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; this.cum.push(this.cum[i] + Math.hypot(b[0] - a[0], b[2] - a[2])); } this.len = this.cum[n];
    const xs = P.map((p) => p[0]), zs = P.map((p) => p[2]); this.c = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2); this.size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    this.hemi.color.set(K.hemi[0]); this.hemi.groundColor.set(K.hemi[1]); this.hemi.intensity = K.hemi[2]; this.sun.color.set(K.sun[0]); this.sun.intensity = K.sun[1]; this.s.environmentIntensity = K.env; this.s.fog.color.set(K.low); this.sky.material.uniforms.top.value.set(K.top); this.sky.material.uniforms.low.value.set(K.low);
    const N = [], cv = []; for (let i = 0; i < n; i++) { const a = P[(i - 1 + n) % n], b = P[(i + 1) % n], x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z) || 1; N.push([-z / l, x / l]); }
    for (let i = 0; i < n; i++) { const g = 4, a = N[(i - g + n) % n], b = N[(i + g) % n], d = this.cum[Math.min(n, i + g)] - this.cum[Math.max(0, i - g)] || 1; cv.push(Math.asin(Math.max(-1, Math.min(1, a[0] * b[1] - a[1] * b[0]))) / d); } // positive = the corner's centre lies on the positive side
    const soft = cv.map((_, i) => { let q = 0; for (let j = -6; j <= 6; j++) q += cv[(i + j + n) % n]; return q / 13; }), geo = (v, ix, at = {}) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); for (const [k, [a, z]] of Object.entries(at)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, z)); g.setIndex(ix); g.computeVertexNormals(); return g; };
    const reach = (i, s, o) => { const k = soft[i] * s; return k > 0 ? Math.min(o, Math.max(W + 1.6, 0.85 / k)) : o; }; // the inside of a hairpin must not fold over itself
    const add = (g, m, sh = true) => { const o = new THREE.Mesh(g, m); o.receiveShadow = sh; this.world.add(o); return o; }, std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.4, ...o });
    const edge = street ? 10.5 : 15, v = [], O = [], S = [], KK = [], ix = [], sv = [], si = [];
    for (let i = 0; i <= n; i++) { const k = i % n, p = P[k], q = N[k], l = reach(k, -1, edge), rr = reach(k, 1, edge); for (const o of [-l, -W - 1.6, 0, W + 1.6, rr]) { v.push(p[0] + q[0] * o, p[1] + (Math.abs(o) > W + 1.6 ? -0.18 : 0.04), p[2] + q[1] * o); O.push(o); S.push(this.cum[i]); KK.push(soft[k]); } const b = i * 5; if (i < n) for (let j = 0; j < 4; j++) ix.push(b + j, b + j + 1, b + j + 5, b + j + 1, b + j + 6, b + j + 5);
      for (const o of [-l, rr]) { const f = Math.sign(o) * Math.min(Math.abs(o) + 1.9 * p[1] + 4, soft[k] * o > 0 ? Math.max(Math.abs(o), 0.95 / Math.abs(soft[k])) : 1e9); sv.push(p[0] + q[0] * o, p[1] - 0.18, p[2] + q[1] * o, p[0] + q[0] * f, -1.8, p[2] + q[1] * f); } const c = i * 4; if (i < n) for (const j of [0, 2]) si.push(c + j, c + j + 1, c + j + 4, c + j + 1, c + j + 5, c + j + 4); }
    this.road = add(geo(v, ix, { o: [O, 1], s: [S, 1], k: [KK, 1] }), patch(std({ roughness: 0.88, envMapIntensity: 0.25 }), '@ float o;@ float s;@ float k;varying float vO;varying float vS;varying float vK;', 'vO=o;vS=s;vK=k;', SURFACE.replace(/\bW\b/g, W.toFixed(1)), { off: U(street && night ? '#565a5e' : K.off), off2: U(street && night ? '#45494d' : K.off2), road: U(K.road), len: U(this.len), street: U(street ? 1 : 0) }));
    const soil = (c1, c2) => patch(std({ roughness: 1, envMapIntensity: 0.25 }), '', '', 'diffuseColor.rgb=mix(c2,c1,.55*vn(vW.xz*.012)+.3*fine(vW.xz*.11,1.)+.15*fine(vW.xz*1.1,1.));', { c1: U(c1), c2: U(c2) });
    add(geo(sv, si), soil(K.ground2, K.ground)); const ground = add(new THREE.CircleGeometry(9000, 64).rotateX(-Math.PI / 2), soil(K.ground2, K.ground)); ground.position.set(this.c.x, -1.7, this.c.z);
    // barriers, left out where another part of the track is close
    const near = (x, z, i) => { for (let j = 0; j < n; j += 3) { const d = Math.abs(j - i); if (Math.min(d, n - d) < 40) continue; if ((P[j][0] - x) ** 2 + (P[j][2] - z) ** 2 < 170) return true; } return false; }, bv = [], bi = [], poles = []; for (const sd of [-1, 1]) { let last = false; for (let i = 0; i <= n; i += 2) { const k = i % n, p = P[k], q = N[k], o = sd * (edge - 0.5), x = p[0] + q[0] * o, z = p[2] + q[1] * o, ok = reach(k, sd, edge) === edge && !near(x, z, k), b = bv.length / 3, h = 1.05; if (ok) { const x2 = x + q[0] * sd * 0.35, z2 = z + q[1] * sd * 0.35; bv.push(x, p[1] - 0.3, z, x, p[1] + h, z, x2, p[1] + h, z2, x2, p[1] - 0.6, z2); if (last) for (let j = 0; j < 3; j++) bi.push(b - 4 + j, b - 3 + j, b + j, b - 3 + j, b + 1 + j, b + j); if (sd > 0 && i % 24 === 0) poles.push([x + q[0] * 2.5, p[1], z + q[1] * 2.5]); } last = ok; } }
    if (bi.length) { const bar = add(geo(bv, bi).toNonIndexed(), patch(std({ color: night ? '#c4cad2' : '#d5d9dd' }), '', '', `float seam=abs(fract((vW.x+vW.z)*.18)-.5);diffuseColor.rgb*=(.84+.16*fine(vW.xz*2.,1.))*mix(.72,1.,smoothstep(.01,.03+fwidth(seam),seam));`)); bar.geometry.computeVertexNormals(); bar.castShadow = true; }
    const inst = (g, m, list, cast = true) => { const im = new THREE.InstancedMesh(g, m, list.length); list.forEach((x, i) => im.setMatrixAt(i, x)); im.castShadow = cast; im.receiveShadow = cast; this.world.add(im); return im; }, M = (x, y, z, a, b = a, c = a, ry = 0) => new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(a, b, c)).setPosition(x, y, z);
    if (night && poles.length) { inst(new THREE.CylinderGeometry(0.12, 0.2, 1, 6).translate(0, 0.5, 0), std({ color: '#59616d' }), poles.map(([x, y, z]) => M(x, y - 1, z, 1, 13, 1))); inst(new THREE.BoxGeometry(2.6, 0.5, 1.2), new THREE.MeshBasicMaterial({ color: '#fff7e0', toneMapped: false }), poles.map(([x, y, z]) => M(x, y + 12, z, 1)), false); }
    { const q = N[0], p = P[0], ry = Math.atan2(-q[1], q[0]), w = W + 2.4, parts = [new THREE.BoxGeometry(0.5, 8, 0.5).translate(-w, 4, 0), new THREE.BoxGeometry(0.5, 8, 0.5).translate(w, 4, 0), new THREE.BoxGeometry(w * 2 + 0.5, 1.5, 0.7).translate(0, 7.6, 0)], g = add(mergeGeometries(parts), std({ color: '#14171c', roughness: 0.5 })); g.castShadow = true; g.position.set(p[0] - q[1] * -2.5, p[1] - 0.3, p[2] - q[0] * 2.5); g.rotation.y = ry; }
    const shape = (f) => { const s = new THREE.Shape(); for (let i = 0; i < f.length; i += 2) i ? s.lineTo(f[i], -f[i + 1]) : s.moveTo(f[i], -f[i + 1]); return s; };
    const gs = []; for (const [h, y, f] of t.buildings) { try { const g = new THREE.ExtrudeGeometry(shape(f), { depth: h + y + 2, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, -2, 0); g.deleteAttribute('uv'); gs.push(g); } catch { /* broken outline */ } }
    if (gs.length) { const win = `vec3 fn=normalize(cross(dFdx(vW),dFdy(vW)));float wall=1.-smoothstep(.5,.7,abs(fn.y)),ac=abs(fn.x)>abs(fn.z)?vW.z:vW.x;vec2 c=vec2(ac/3.4,vW.y/3.3),f=abs(fract(c)-.5),w2=fwidth(c);float pane=(1.-smoothstep(.30-w2.x,.30+w2.x,f.x))*(1.-smoothstep(.26-w2.y,.26+w2.y,f.y))*wall;pane=mix(pane,.3*wall,clamp(max(w2.x,w2.y)*1.6-.5,0.,1.));float lit=step(.62,h2(floor(c)+floor(vW.xz*.01)));diffuseColor.rgb*=.88+.2*vn(vW.xz*.03);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.10,.14),pane*.85);`, m = patch(std({ color: K.build, roughness: 0.7, envMapIntensity: 0.5 }), '', '', win); const was = m.onBeforeCompile; m.onBeforeCompile = (q) => { was(q); if (night) q.fragmentShader = q.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.74,.4)*pane*lit*.9;'); }; m.customProgramCacheKey = () => win + night; add(mergeGeometries(gs), m).castShadow = true; }
    const ws = t.waters.map((f) => new THREE.ShapeGeometry(shape(f)).rotateX(-Math.PI / 2)); if (ws.length) add(mergeGeometries(ws), patch(new THREE.MeshStandardMaterial({ color: K.water, roughness: 0.16, metalness: 0.25 }), '', '', 'diffuseColor.rgb*=.85+.3*vn(vW.xz*.02);')).position.y = -1;
    const k = t.trees.length / 3; if (k) { const g1 = mergeGeometries([new THREE.IcosahedronGeometry(1, 1).scale(1, 1.15, 1).translate(0, 1.9, 0), new THREE.IcosahedronGeometry(0.72, 1).translate(0.45, 1.25, 0.3), new THREE.IcosahedronGeometry(0.66, 1).translate(-0.5, 1.35, -0.2)]), g2 = new THREE.CylinderGeometry(0.11, 0.17, 1.6, 6).translate(0, 0.5, 0), list = Array.from({ length: k }, (_, i) => { const s = 2 + ((i * 7919) % 100) / 60; return M(t.trees[i * 3], t.trees[i * 3 + 1] * 0.8, t.trees[i * 3 + 2], s, s * (0.9 + ((i * 31) % 10) / 25), s, i); });
      const im = inst(g1, patch(std({ color: '#ffffff', side: THREE.FrontSide }), '', '', 'diffuseColor.rgb*=.72+.56*vn(vW.xz*1.3+vW.y*1.7);'), list), col = new THREE.Color(); for (let i = 0; i < k; i++) im.setColorAt(i, col.set(K.tree).offsetHSL(((i * 37) % 10 - 5) * 0.006, 0, ((i * 13) % 10 - 5) * 0.008)); inst(g2, std({ color: '#5b4633' }), list); }
    // wide bright line for the whole-track view, where the real road would be a hair
    const wide = Math.max(W, this.size / 130), lv = [], li = []; for (let i = 0; i <= n; i++) { const p = P[i % n], q = N[i % n]; lv.push(p[0] - q[0] * wide, p[1] + 4, p[2] - q[1] * wide, p[0] + q[0] * wide, p[1] + 4, p[2] + q[1] * wide); if (i < n) li.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } this.line = add(geo(lv, li), new THREE.MeshBasicMaterial({ color: K.line, side: THREE.DoubleSide, toneMapped: false }), false);
    this.snap = true;
  }
  at(f, off = 0) { const P = this.t.pts, n = P.length, d = (f - Math.floor(f)) * this.len; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (this.cum[m] <= d) a = m; else b = m; } const u = (d - this.cum[a]) / (this.cum[a + 1] - this.cum[a] || 1), p = P[a], q = P[(a + 1) % n], r = P[(a + 2) % n], o = P[(a - 1 + n) % n]; const dx = (q[0] - o[0]) * (1 - u) + (r[0] - p[0]) * u, dz = (q[2] - o[2]) * (1 - u) + (r[2] - p[2]) * u, l = Math.hypot(dx, dz) || 1; return { x: p[0] + (q[0] - p[0]) * u - (dz / l) * off, y: p[1] + (q[1] - p[1]) * u, z: p[2] + (q[2] - p[2]) * u + (dx / l) * off, h: Math.atan2(dx, dz), g: Math.atan2(q[1] - p[1], this.cum[a + 1] - this.cum[a] || 1) }; }
  /** cars: [{no, f (0..1), ella, tag, colour, hide, pit}] */
  cars(list) {
    let i = 0; const m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), qn = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), on = new Set(); this.ella.visible = false; this.focus = null;
    for (const c of list) {
      if (c.hide) continue; const p = this.at(c.f, c.pit ? 12 : c.ella ? 0 : (parseInt(c.no) % 2 ? 2.7 : -2.7)); v.set(p.x, p.y + 0.1, p.z); const d = this.cam.position.distanceTo(v), s = Math.max(1, d / (c.ella ? 75 : 110)); e.set(-p.g, p.h, 0); qn.setFromEuler(e); sc.setScalar(Math.min(s, this.size / 75));
      if (c.ella) { this.ella.visible = true; this.ella.position.copy(v); this.ella.quaternion.copy(qn); this.ella.scale.copy(sc); this.focus = p; } else if (i < 30) { m.compose(v, qn, sc); this.rivals.setMatrixAt(i, m); this.rivals.setColorAt(i, col.set(c.colour || '#8892a0')); i++; }
      if (!c.tag) continue; const key = c.no + c.tag; on.add(key); let l = this.labels.get(key); if (!l) { l = label(c.tag, c.ella); this.labels.set(key, l); this.s.add(l); } l.position.set(v.x, v.y + 1.9 * sc.x, v.z); l.visible = c.ella || (this.mode !== 'map' && d < 700);
    }
    this.rivals.count = i; this.rivals.instanceMatrix.needsUpdate = true; if (this.rivals.instanceColor) this.rivals.instanceColor.needsUpdate = true;
    for (const [k, l] of this.labels) if (!on.has(k)) { this.s.remove(l); l.material.map.dispose(); l.material.dispose(); this.labels.delete(k); }
  }
  size_() { const c = this.r.domElement, w = c.clientWidth, h = c.clientHeight; if (w !== this.w || h !== this.h || this.pr !== this.pr0) { this.w = w; this.h = h; this.pr0 = this.pr; this.r.setPixelRatio(this.pr); this.r.setSize(w, h, false); } const { b, r } = this.pad; this.cam.aspect = w / h; this.cam.setViewOffset(w, h, r / 2, b / 2, w, h); this.cam.updateProjectionMatrix(); return Math.min(1, (w - r) / (h - b)) * ((h - b) / h); }
  render(dt) {
    if (!this.t) return; const asp = this.size_(), map = this.mode === 'map' || !this.focus; this.line.visible = map; this.ring.visible = this.mode === 'heli'; this.s.fog.near = map ? 1e5 : 700; this.s.fog.far = map ? 2e5 : 3200; const o = this.orbit, f = this.focus, L = new THREE.Vector3(), Q = new THREE.Vector3(); let k = 1 - Math.exp(-dt * 3.2);
    if (f && this.lastF && this.mode !== 'map') { const mx = f.x - this.lastF.x, my = f.y - this.lastF.y, mz = f.z - this.lastF.z; if (Math.hypot(mx, mz) < 60) for (const q of [this.pos, this.look]) { q.x += mx; q.y += my; q.z += mz; } } this.lastF = f; if (this.mode === 'map' || !f) { if (!this.still) o.a += dt * 0.03; const R = (this.size * 1.3 * o.z) / Math.max(0.5, asp); L.copy(this.c); Q.set(this.c.x + Math.sin(o.a) * Math.cos(o.e) * R, Math.sin(o.e) * R, this.c.z + Math.cos(o.a) * Math.cos(o.e) * R); k = 1 - Math.exp(-dt * 2.4); }
    else if (this.mode === 'chase') { const a = f.h + Math.PI + (o.a - 0.6), R = 13 * o.z; L.set(f.x + Math.sin(f.h) * 1.5, f.y + 0.9, f.z + Math.cos(f.h) * 1.5); Q.set(f.x + Math.sin(a) * R, f.y + 1.6 + R * 0.24, f.z + Math.cos(a) * R); k = 1 - Math.exp(-dt * 9); }
    else { const a = o.a + Math.PI, R = 50 * o.z; L.set(f.x, f.y + 0.5, f.z); Q.set(f.x + Math.sin(a) * Math.cos(o.e) * R, f.y + Math.sin(o.e) * R, f.z + Math.cos(a) * Math.cos(o.e) * R); k = 1 - Math.exp(-dt * 6); }
    if (this.snap) { k = 1; this.snap = false; } this.look.lerp(L, k); this.pos.lerp(Q, k); this.cam.position.copy(this.pos); this.cam.lookAt(this.look);
    // the near plane follows the distance, or depth precision runs out far away and flat surfaces flicker
    this.cam.near = Math.max(0.8, this.pos.distanceTo(this.look) * 0.06); this.cam.updateProjectionMatrix(); this.sky.position.copy(this.pos); this.sky.scale.setScalar(this.cam.near * 20);
    // shadows only around the car; the light moves in whole shadow pixels, so their edges stay still
    const sc = this.sun.shadow.camera, half = this.mode === 'chase' ? 70 : 60 + 60 * o.z; if (sc.right !== half) { sc.left = sc.bottom = -half; sc.right = sc.top = half; sc.near = 50; sc.far = 900; sc.updateProjectionMatrix(); }
    const T = this.sun.target.position, px = (half * 2) / 2048, X = new THREE.Vector3(0, 1, 0).cross(this.sunDir).normalize(), Y = this.sunDir.clone().cross(X), C0 = map ? this.c : this.look; T.copy(C0).addScaledVector(X, Math.round(C0.dot(X) / px) * px - C0.dot(X)).addScaledVector(Y, Math.round(C0.dot(Y) / px) * px - C0.dot(Y)); this.sun.position.copy(T).addScaledVector(this.sunDir, 450); this.sun.castShadow = !map && !this.plain;
    this.r.render(this.s, this.cam);
    this.ft += (dt * 1000 - this.ft) * 0.03; if (this.ft > (this.slow || 30)) { if (this.pr > 1.2) this.pr *= 0.85; else if (!this.plain) this.plain = true; else if (this.pr > 0.9) this.pr *= 0.85; this.ft = 18; }
  }
}
