// 자연물: 눈 쌓인 가문비나무(가지 카드), 자작나무(겨울 나목), 눈 위로 솟은 마른 풀, 눈 둔덕, 바위, 쓰러진 통나무
// world.js와 순환 import이므로 모듈 최상위에서는 world.js 값을 쓰지 않는다(함수 안에서만 사용).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainH, lakeE, rng, ss, fbm, WATER, TREELINE, snowRockMat, FIRE } from './world.js';
import { pbr, canvasTex, worldUV } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// 가문비 가지 한 장: 짙은 침엽 + 위에 얹힌 눈덩이
function needleTex() {
  return canvasTex(256, 128, (g, w, h) => {
    const r = rng(21), half = u => h * 0.47 * (1 - (u / w) ** 1.6) * Math.min(1, 0.45 + u / (w * 0.2));
    g.lineCap = 'round';
    g.strokeStyle = '#3a2a1d'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w * 0.97, h / 2); g.stroke();
    for (let i = 0; i < 14; i++) { // 잔가지
      const u = w * (0.08 + 0.8 * r()), s = r() < 0.5 ? -1 : 1;
      g.lineWidth = 1.5; g.beginPath(); g.moveTo(u, h / 2); g.lineTo(u + half(u) * 0.8, h / 2 + s * half(u) * 0.9); g.stroke();
    }
    const greens = ['#16301f', '#1d3a27', '#244530', '#2c5036', '#13281a'];
    for (let i = 0; i < 2600; i++) {
      const u = r() * w * 0.98, hw = half(u), v = h / 2 + (r() * 2 - 1) * hw;
      const a = Math.atan2(v - h / 2, 8) + (r() - 0.5) * 1.2, len = 5 + r() * 9 * (1 - u / w * 0.5);
      g.strokeStyle = greens[(r() * greens.length) | 0]; g.lineWidth = 1.2 + r();
      g.beginPath(); g.moveTo(u, v); g.lineTo(u + Math.cos(a) * len, v + Math.sin(a) * len); g.stroke();
    }
    for (let i = 0; i < 46; i++) { // 눈덩이(가운데 쪽에 몰림)
      const u = w * (0.05 + 0.85 * r() ** 1.3), hw = half(u) * 0.75, v = h / 2 + (r() * 2 - 1) * hw;
      const s = 4 + r() * 10 * (1 - u / w);
      g.fillStyle = `rgba(${236 + r() * 14 | 0},${242 + r() * 10 | 0},250,1)`;
      g.beginPath(); g.ellipse(u, v, s * 1.6, s, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(180,195,215,0.5)'; g.beginPath(); g.ellipse(u + s * 0.3, v + s * 0.5, s * 1.2, s * 0.35, 0, 0, 7); g.fill();
    }
  });
}

function grassTex() {
  return canvasTex(128, 128, (g, w, h) => {
    const r = rng(41), cols = ['#8a7448', '#a08a5a', '#6f5c38', '#b39d6c', '#7d6a45'];
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const x = w * (0.15 + 0.7 * r()), top = h * (0.05 + 0.5 * r()), bend = (r() - 0.5) * 40;
      g.strokeStyle = cols[(r() * cols.length) | 0]; g.lineWidth = 1 + r() * 1.6;
      g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + bend * 0.3, (h + top) / 2, x + bend, top); g.stroke();
    }
  });
}

function birchTex() {
  return canvasTex(128, 512, (g, w, h) => {
    const r = rng(55);
    g.fillStyle = '#e9e6df'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(200,195,185,${0.2 + r() * 0.3})`; g.fillRect(0, r() * h, w, 1 + r() * 6); }
    for (let i = 0; i < 90; i++) { // 가로 껍질눈과 검은 반점
      g.fillStyle = r() < 0.7 ? '#2a2622' : '#5b544b';
      const y = r() * h, x = r() * w;
      g.beginPath(); g.ellipse(x, y, 4 + r() * 16, 0.8 + r() * 2.4, 0, 0, 7); g.fill();
    }
  });
}

// 카드형 가문비 지오메트리 (tiers 단 x per 가지, cross=수직 카드도 추가)
function spruceGeo(tiers, per, H, R, cross, seed) {
  const pos = [], nor = [], uv = [], idx = [], r = rng(seed);
  const quad = (a, b, c, d, n) => {
    const o = pos.length / 3;
    for (const p of [a, b, c, d]) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); }
    uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const P = (o, d1, s1, d2, s2) => o.clone().addScaledVector(d1, s1).addScaledVector(d2, s2);
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y = H * (0.14 + 0.8 * k), L = R * (1 - k) ** 0.95 + 0.3;
    for (let i = 0; i < per; i++) {
      const a = (i / per) * Math.PI * 2 + t * 2.39 + r() * 0.5;
      const dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x);
      const base = V(0, y, 0).addScaledVector(dir, 0.05), tip = V(0, y - L * (0.22 + r() * 0.18), 0).addScaledVector(dir, L);
      const w = L * 0.5, n = dir.clone().multiplyScalar(0.55).add(UP).normalize();
      quad(P(base, side, -w * 0.3, UP, 0), P(tip, side, -w * 0.5, UP, 0), P(tip, side, w * 0.5, UP, 0), P(base, side, w * 0.3, UP, 0), n);
      if (cross) quad(P(base, UP, -w * 0.2, side, 0), P(tip, UP, -w * 0.3, side, 0), P(tip, UP, w * 0.3, side, 0), P(base, UP, w * 0.2, side, 0), n);
    }
  }
  for (const a of [0, Math.PI / 2]) { // 꼭대기 순
    const s = V(Math.cos(a), 0, Math.sin(a)), y0 = H * 0.9, y1 = H + 0.3;
    const b0 = V(0, y0, 0), b1 = V(0, y1, 0);
    quad(P(b0, s, -0.35, UP, 0), P(b1, s, -0.05, UP, 0), P(b1, s, 0.05, UP, 0), P(b0, s, 0.35, UP, 0), s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

function trunkGeo(H, rad) {
  const g = new THREE.CylinderGeometry(rad * 0.15, rad, H, 8); g.translate(0, H / 2, 0);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rad * 6.28 / 0.8, uv.getY(i) * H / 0.8);
  return g;
}

function birchGeo() {
  const parts = [], r = rng(33);
  const branch = (p0, dir, len, rad, depth) => {
    const g = new THREE.CylinderGeometry(rad * 0.55, rad, len, depth === 2 ? 9 : 5);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * len / 3);
    g.translate(0, len / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir)); g.translate(p0.x, p0.y, p0.z);
    parts.push(g);
    if (!depth) return;
    const n = depth === 2 ? 7 : 3;
    for (let i = 0; i < n; i++) {
      const t = depth === 2 ? 0.4 + 0.55 * (i / n) + r() * 0.05 : 0.3 + 0.6 * r();
      const q = p0.clone().addScaledVector(dir, len * t), a = r() * Math.PI * 2;
      const nd = dir.clone().multiplyScalar(0.8).add(V(Math.cos(a), 0.35, Math.sin(a))).normalize();
      branch(q, nd, len * (0.32 + 0.15 * r()) * (1 - t * 0.35), rad * 0.4 * (1 - t * 0.5), depth - 1);
    }
  };
  branch(V(0, 0, 0), V(0.04, 1, 0.02).normalize(), 10, 0.17, 2);
  return mergeGeometries(parts);
}

function rockGeo(seed) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, r = rng(seed), o = r() * 50;
  for (let i = 0; i < p.count; i++) {
    const v = V(p.getX(i), p.getY(i), p.getZ(i)), n = 0.75 + 0.5 * fbm(v.x * 1.3 + o, v.z * 1.3 + v.y, 3);
    v.multiplyScalar(n); v.y = v.y > 0 ? v.y * 0.7 : v.y * 0.3; p.setXYZ(i, v.x * 1.2, v.y, v.z);
  }
  g.computeVertexNormals(); worldUV(g, 1.5);
  const nn = g.attributes.normal, rock = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) rock[i] = ss(0.65, 0.3, nn.getY(i)); // 윗면엔 눈
  g.setAttribute('rock', new THREE.BufferAttribute(rock, 1));
  return g;
}

function scatter(n, rmin, rmax, seed, ok) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n * 12 && out.length < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(rmin * rmin + r() * (rmax * rmax - rmin * rmin));
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (ok(x, z, r)) out.push({ x, z, y: terrainH(x, z), s: r(), a: r() * Math.PI * 2 });
  }
  return out;
}

function instanced(geo, m, list, toMatrix, shadow) {
  const im = new THREE.InstancedMesh(geo, m, list.length), M = new THREE.Matrix4();
  list.forEach((p, i) => { im.setMatrixAt(i, toMatrix(p, M)); });
  im.castShadow = !!shadow; im.receiveShadow = true; im.computeBoundingSphere(); return im;
}
// 격자 칸(cell m)마다 따로 인스턴싱: 칸별 경계구로 시야/그림자 절두체 밖 칸은 통째로 건너뛴다
function chunked(geo, m, list, toMatrix, shadow, cell) {
  const cells = new Map(), g = new THREE.Group();
  for (const p of list) { const k = Math.floor(p.x / cell) + ',' + Math.floor(p.z / cell); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
  for (const l of cells.values()) g.add(instanced(geo, m, l, toMatrix, shadow));
  return g;
}
const TRS = (M, x, y, z, ry, sx, sy, sz) => M.compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), V(sx, sy ?? sx, sz ?? sx));

export function createNature(ctx, W) {
  const { scene } = ctx, low = ctx.isTouch, G = new THREE.Group(); scene.add(G);
  const dry = (x, z) => lakeE(x, z) > 1.03 && terrainH(x, z) > WATER + 0.8;
  const clear = (x, z) => Math.hypot(x, z) > 9 && Math.hypot(x - FIRE.x, z - FIRE.z) > 4;
  const view = (x, z) => !(z > 0 && Math.abs(x) < z * 0.45 + 12 && z < 700); // 카라반 → 호수 시야는 비워 둔다
  const forest = (x, z, k) => fbm(x * 0.008 + 7, z * 0.008, 3) > k;
  const slope = (x, z) => { const h = terrainH(x, z); return Math.hypot(terrainH(x + 4, z) - h, terrainH(x, z + 4) - h) / 4; };

  // ---- 가문비나무 ----
  const needles = needleTex();
  const leafMat = new THREE.MeshStandardMaterial({ map: needles, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const barkMat = pbr('pine_bark', { color: 0x9a8a7a }, 0.8);
  const nearT = scatter(low ? 450 : 1000, 28, 380, 101, (x, z, r) => dry(x, z) && clear(x, z) && view(x, z) && (forest(x, z, 0.47) || r() < 0.12));
  const midT = scatter(low ? 1200 : 3000, 380, 800, 202, (x, z) => forest(x, z, 0.47) && dry(x, z) && slope(x, z) < 0.6);
  const placeTree = (p, M) => { const s = 0.65 + p.s * 0.75; return TRS(M, p.x, p.y - 0.15, p.z, p.a, s, s * (0.9 + p.s * 0.25), s); };
  const nearGeo = spruceGeo(16, 8, 13, 3.2, true, 7), midGeo = spruceGeo(7, 5, 13, 3.2, true, 8), trunk = trunkGeo(13, 0.28);
  G.add(chunked(nearGeo, leafMat, nearT, placeTree, true, 120), chunked(trunk, barkMat, nearT, placeTree, true, 120));
  G.add(chunked(midGeo, leafMat, midT, placeTree, false, 400), chunked(trunk, barkMat, midT, placeTree, false, 400));
  nearT.forEach(p => { const k = 0.3 * (0.65 + p.s * 0.75); W.colliders.push({ x0: p.x - k, x1: p.x + k, z0: p.z - k, z1: p.z + k }); });

  // 800m 밖 ~ 산비탈: 3D 가문비를 미리 찍은 사진(임포스터)을 카메라 쪽으로 도는 판에 붙여 빽빽하게 심는다(나무당 삼각형 2개)
  const bbTex = (() => {
    const rt = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const sc = new THREE.Scene(), R = 3.6, Ht = 13.6;
    sc.add(new THREE.Mesh(nearGeo, new THREE.MeshBasicMaterial({ map: needles, alphaTest: 0.45, side: THREE.DoubleSide })));
    sc.add(new THREE.Mesh(trunk, new THREE.MeshBasicMaterial({ color: 0x3a2c22 })));
    const cam = new THREE.OrthographicCamera(-R, R, Ht, 0, -20, 20);
    const r = ctx.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(sc, cam); r.setRenderTarget(prev);
    return { tex: rt.texture, R, Ht };
  })();
  const bbGeo = new THREE.PlaneGeometry(bbTex.R * 2, bbTex.Ht); bbGeo.translate(0, bbTex.Ht / 2, 0);
  const bbN = bbGeo.attributes.normal; for (let i = 0; i < bbN.count; i++) bbN.setXYZ(i, 0, 1, 0); // 위쪽 법선: 하늘빛·햇빛을 고르게
  const bbMat = new THREE.MeshStandardMaterial({ map: bbTex.tex, alphaTest: 0.35, roughness: 0.95, color: 0xb8c0b8 });
  bbMat.onBeforeCompile = sh => { // 원통형 빌보드: 줄기 축(Y)은 고정, 카메라 쪽으로만 돈다
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `
      vec4 cW = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float bsx = length(instanceMatrix[0].xyz), bsy = length(instanceMatrix[1].xyz);
      vec3 tc = cameraPosition - cW.xyz; tc.y = 0.0;
      vec3 rt = normalize(vec3(tc.z, 0.0, -tc.x) + vec3(1e-5));
      vec4 mvPosition = viewMatrix * vec4(cW.xyz + rt * transformed.x * bsx + vec3(0.0, transformed.y * bsy, 0.0), 1.0);
      gl_Position = projectionMatrix * mvPosition;`);
  };
  const bbT = scatter(low ? 40000 : 120000, 800, 5200, 303, (x, z) => {
    if (!forest(x, z, 0.5)) return false; // 숲 덩어리에 몰아 심어 빽빽하게
    const h = terrainH(x, z); return h < TREELINE && h > WATER + 1 && lakeE(x, z) > 1.03 && slope(x, z) < 1.4;
  });
  G.add(chunked(bbGeo, bbMat, bbT, (p, M) => { const s = 0.7 + p.s * 0.8; return TRS(M, p.x, p.y - 0.5, p.z, 0, s, s * (0.85 + p.s * 0.3), s); }, false, 900));

  // ---- 자작나무 ----
  const birchMat = new THREE.MeshStandardMaterial({ map: birchTex(), roughness: 0.85 });
  const birT = scatter(low ? 60 : 160, 18, 320, 404, (x, z, r) => dry(x, z) && clear(x, z) && view(x, z) && (!forest(x, z, 0.47) || r() < 0.3));
  const placeBirch = (p, M) => { const s = 0.7 + p.s * 0.6; return TRS(M, p.x, p.y - 0.1, p.z, p.a, s); };
  G.add(chunked(birchGeo(), birchMat, birT, placeBirch, true, 120));
  birT.forEach(p => { const k = 0.17 * (0.7 + p.s * 0.6); W.colliders.push({ x0: p.x - k, x1: p.x + k, z0: p.z - k, z1: p.z + k }); });

  // ---- 눈 위로 솟은 마른 풀 (바람에 흔들림) ----
  const tuft = (() => {
    const qs = [];
    for (let i = 0; i < 3; i++) { const q = new THREE.PlaneGeometry(0.55, 0.5); q.translate(0, 0.25, 0); q.rotateY(i * Math.PI / 3); qs.push(q); }
    const g = mergeGeometries(qs), n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); // 위쪽 법선: 카드가 고르게 밝게
    return g;
  })();
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
  const windU = { value: 0 };
  grassMat.onBeforeCompile = sh => {
    sh.uniforms.wTime = windU;
    sh.vertexShader = 'uniform float wTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float hh = max(position.y, 0.0) * 2.0; vec3 ip = instanceMatrix[3].xyz;
      transformed.x += (sin(wTime * 1.6 + ip.x * 0.35 + ip.z * 0.2) * 0.6 + 0.4) * 0.07 * hh * hh;
      transformed.z += sin(wTime * 1.1 + ip.z * 0.3) * 0.03 * hh * hh;`);
  };
  const grT = scatter(low ? 4000 : 11000, 4, 160, 505, (x, z, r) => dry(x, z) && clear(x, z) && fbm(x * 0.05, z * 0.05 + 3, 2) > 0.42 + r() * 0.1);
  const grass = chunked(tuft, grassMat, grT, (p, M) => TRS(M, p.x, p.y - 0.12, p.z, p.a, 0.6 + p.s * 0.9), false, 40); G.add(grass);

  // ---- 눈 둔덕 ----
  const snowMat = pbr('snow_02', { color: 0xf2f5f8, roughness: 0.9 }, 2.5);
  const moundG = worldUV(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 2.5);
  const mounds = new THREE.Group(); G.add(mounds);
  const moT = scatter(low ? 120 : 280, 10, 380, 606, (x, z) => dry(x, z) && clear(x, z));
  mounds.add(instanced(moundG, snowMat, moT, (p, M) => TRS(M, p.x, p.y - 0.25, p.z, p.a, 1.5 + p.s * 3, 0.35 + p.s * 0.5, 1.2 + p.s * 2.4), false));

  // ---- 바위 (윗면은 눈) ----
  const rockMat = snowRockMat(1);
  const roT = scatter(low ? 90 : 200, 12, 450, 707, (x, z, r) => terrainH(x, z) > WATER - 0.5 && clear(x, z) && (lakeE(x, z) < 1.06 || r() < 0.5));
  [0, 1, 2].forEach(v => {
    const list = roT.filter((_, i) => i % 3 === v);
    G.add(instanced(rockGeo(900 + v), rockMat, list, (p, M) => { const s = 0.3 + p.s ** 2 * 2.2; return TRS(M, p.x, p.y - s * 0.15, p.z, p.a, s); }, true));
  });
  roT.forEach(p => { const s = 0.3 + p.s ** 2 * 2.2; if (s > 0.5) W.colliders.push({ x0: p.x - s, x1: p.x + s, z0: p.z - s, z1: p.z + s }); });

  // ---- 쓰러진 통나무 ----
  const logs = new THREE.Group(); G.add(logs);
  const logBark = pbr('pine_bark', { color: 0x7d6e60 }, 0.8);
  scatter(low ? 14 : 30, 15, 300, 808, (x, z) => dry(x, z) && clear(x, z) && view(x, z)).forEach(p => {
    const len = 3 + p.s * 4, rad = 0.18 + p.s * 0.15, g = new THREE.Group();
    const lg = new THREE.CylinderGeometry(rad, rad * 1.1, len, 14), uv = lg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rad * 6.28 / 0.8, uv.getY(i) * len / 0.8);
    const l = new THREE.Mesh(lg, logBark); l.rotation.z = Math.PI / 2; l.castShadow = l.receiveShadow = true; g.add(l);
    const cap = new THREE.Mesh(worldUV(new THREE.CylinderGeometry(rad * 0.9, rad * 1.05, len * 0.9, 14, 1, false, 0, Math.PI), 2.5), snowMat);
    cap.rotation.z = Math.PI / 2; cap.scale.set(0.5, 1, 1); cap.position.y = rad * 0.6; // +x 반원통 → 회전 후 위쪽, 납작하게 cap.receiveShadow = true; g.add(cap);
    g.position.set(p.x, p.y + rad * 0.6, p.z); g.rotation.y = p.a; logs.add(g);
    const c = Math.cos(p.a) * len / 2, s = Math.sin(p.a) * len / 2;
    W.colliders.push({ x0: p.x - Math.abs(c) - rad, x1: p.x + Math.abs(c) + rad, z0: p.z - Math.abs(s) - rad, z1: p.z + Math.abs(s) + rad });
  });

  G.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; }); // 전부 고정 물체
  return {
    grass, reflectHide: [grass, mounds, logs],
    update(dt, t) { windU.value = t; },
  };
}
