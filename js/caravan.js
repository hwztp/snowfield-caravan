// 카라반 외관(caravan_reference.webp 기준) + 실내 + 가구 상호작용
// 좌표: +X = 앞(견인봉), +Z = 문 있는 쪽, 원점 = 차축 아래 지면. 타이어 지름 D = 0.85m 기준으로 비율 유지.
import * as THREE from 'three';
import { mat, B, cyl, rod, ss } from './world.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, worldUV, canvasTex } from './textures.js';
import { RECORDS } from './audio.js';

const XR = -2.0, XF = 2.66, HW = 1.4, YB = 0.77, YT = 3.06, RN = 1.36, RR = 0.42, RB = 0.17, RFB = 0.12, T = 0.07;
const FY = 0.85, WY = 1.78; // 실내 바닥 높이, 크림 허리선 높이
const DOOR = { x0: 0.47, x1: 1.40, y0: 0.82, y1: 2.72 };
// shortcut: 실내 배치는 임시안(계획서 10장 평면 미확정), 사용자가 평면을 확정하면 이 표의 숫자만 고친다.
const L = {
  part: -0.1, bedDoor: [-0.45, 0.35],                    // 침실 칸막이 x, 미닫이 개구부 z
  bed: [-1.93, -0.75, -1.33, 0.45], desk: [-1.93, -1.2, 0.75, 1.33], stool: [-0.95, 1.04],
  shower: [-0.04, 0.72, -1.33, -0.55], counter: [0.76, 1.86, -1.33, -0.75], cabinet: [0.76, 1.70],
  bench: [2.12, 2.59], table: [1.55, 2.05, -0.55, 0.55], recCab: [1.45, 2.08, 0.98, 1.33],
};
const WIN_PZ = [[-1.47, -0.21, 1.85, 2.63]];                    // (침실 창은 이전보다 가로·세로 20% 확대)                     // 문 쪽 벽 창(침실)
const WIN_NZ = [[-1.68, -0.72, 1.85, 2.51], [1.75, 2.3, 1.85, 2.35]]; // 반대쪽 벽 창(침실, 식탁)
const C = { sage: 0x9db5a0, cream: 0xefe4cb, alu: 0xb9bec0, rubber: 0x1e1e1e, steel: 0x55585a, tank: 0xe8e8e2, refl: 0xc0392b,
  vent: 0xe4e4dc, curtain: 0xcdbfa3, wall: 0xf1e8d8, wood: 0xc9a27e, woodL: 0xe3c9a8, woodD: 0x9c7a5c, terra: 0xd98e73,
  blue: 0xa8c3d6, blanket: 0xe8d7c3, snow: 0xf4f7fa, coral: 0xe58f7b, char: 0x4a4a4e, white: 0xf6f4ee };
const BOOKS = [
  { title: '눈의 문법', pages: ['눈은 소리를 지우는 법을 안다.\n발자국 하나, 숨 한 번,\n그리고 다시 고요.', '호수는 아직 얼지 않았다.\n차가운 것들 사이에서도\n끝내 흐르는 것이 있다.', '서두르지 않아도 괜찮다.\n쌓이는 것은 모두\n천천히 쌓인다.'] },
  { title: '카라반 부엌 수첩', pages: ['[따뜻한 코코아]\n우유를 데우고 코코아 두 스푼.\n마시멜로는 마음껏.', '[생강차]\n얇게 썬 생강을 끓는 물에 10분.\n꿀 한 숟가락은 마지막에.', '[모닥불 군고구마]\n호일에 싸서 숯불 가장자리에.\n기다리는 시간까지가 요리다.'] },
  { title: '별 보는 밤', pages: ['북쪽 하늘을 오래 바라보세요.\n오로라는 서두르는 사람에게\n잘 나타나지 않습니다.', '유성을 보면 소원을 빌기보다\n그냥 "아" 하고 감탄해도 됩니다.\n그것도 충분히 좋은 대답이니까요.', '추우면 들어와도 됩니다.\n모닥불은 언제나\n켜져 있으니까요.'] },
];
const V = (x, y, z) => new THREE.Vector3(x, y, z), V2 = (x, y) => new THREE.Vector2(x, y), DS = THREE.DoubleSide;

// 옆면 실루엣(XY): 뒤는 각지고 둥근 모서리, 앞은 큰 반경의 둥근 코. 반시계 방향.
function arc(cx, cy, r, a0, a1, n, out) { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push(V2(cx + r * Math.cos(a), cy + r * Math.sin(a))); } }
function profile() {
  const p = [], d = Math.PI / 180;
  arc(XR + RB, YB + RB, RB, 180 * d, 270 * d, 3, p);
  arc(XF - RFB, YB + RFB, RFB, 270 * d, 360 * d, 3, p);
  const bandStart = p.length - 1;
  arc(XF - RN, YT - RN, RN, 0, 90 * d, 14, p);
  arc(XR + RR, YT - RR, RR, 90 * d, 180 * d, 6, p);
  return { pts: p, band: p.slice(bandStart).concat([p[0]]) }; // 크림 띠: 아래 변을 뺀 윤곽 전체
}
function inset(p, t) {
  const n = p.length;
  return p.map((v, i) => {
    const e1 = v.clone().sub(p[(i - 1 + n) % n]).normalize(), e2 = p[(i + 1) % n].clone().sub(v).normalize();
    return v.clone().addScaledVector(V2(-(e1.y + e2.y), e1.x + e2.x).normalize(), t);
  });
}
function strip(p, z0, z1) { // 윤곽을 Z로 쓸어 만든 지붕/앞/뒤/바닥면
  const pos = [], idx = [], n = p.length;
  p.forEach(v => pos.push(v.x, v.y, z0, v.x, v.y, z1));
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = i * 2, b = a + 1, c = j * 2, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function rrPath(x0, x1, y0, y1, r, P = THREE.Path) {
  const s = new P(); s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0); s.lineTo(x1, y1 - r);
  s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2); s.lineTo(x0 + r, y1); s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x0, y0 + r); s.absarc(x0 + r, y0 + r, r, Math.PI, 1.5 * Math.PI); return s;
}

export function buildCaravan(ctx) {
  const { scene, world, inter } = ctx;
  const G = new THREE.Group(); scene.add(G);
  const col = (x0, x1, z0, z1, on = true) => { const c = { x0, x1, z0, z1, on }; world.colliders.push(c); return c; };
  const sfx = k => ctx.audio.sfx(k);
  const tw = [], tween = (fn, v = 0) => { const s = { v, t: v, fn }; fn(v); tw.push(s); return s; }, flip = s => (s.t = s.t ? 0 : 1);
  const spot = (parent, pos, quat = new THREE.Quaternion(), slot = false) => ({ parent, pos, quat, slot, item: null });
  const homeOf = o => spot(o.parent, o.position.clone(), o.quaternion.clone());
  const seat = (x, y, z, yaw, pitch) => () => ctx.player.sit(V(x, y, z), yaw, pitch);
  const group = () => { const g = new THREE.Group(); G.add(g); return g; };

  const ENV_IN = 0.3; // 실내 재질은 하늘 환경광을 30%만 받는다(벽 너머 빛이 새 보이지 않게)
  const paint = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.2, ...o });
  const imat = (c, o = {}) => mat(c, { envMapIntensity: ENV_IN, ...o });
  const fab = (c, o = {}) => pbr('rough_linen', { color: c, envMapIntensity: ENV_IN, ...o }, 0.4);
  const sage = paint(C.sage, { side: DS }), cream = paint(C.cream), creamDS = paint(C.cream, { side: DS }),
    wall = pbr('ash_veneer', { color: 0xf6efe4, side: DS, envMapIntensity: ENV_IN, roughness: 0.7 }, 1.2),
    alu = mat(C.alu, { metalness: 1, roughness: 0.32 }), rubber = mat(C.rubber, { roughness: 0.9 }), steel = mat(C.steel, { metalness: 0.8, roughness: 0.5 }),
    snow = pbr('snow_02', { color: 0xf2f5f8 }, 2), floor = pbr('plank_flooring_02', { envMapIntensity: ENV_IN }, 1.6),
    wood = pbr('oak_veneer_01', { color: 0xf0d8c0, envMapIntensity: ENV_IN }, 1), woodL = pbr('ash_veneer', { color: 0xf3e2c8, envMapIntensity: ENV_IN }, 1),
    woodD = pbr('oak_veneer_01', { color: 0x9a7458, envMapIntensity: ENV_IN }, 1);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xdfeef5, transparent: true, opacity: 0.12, roughness: 0.03, side: DS, depthWrite: false });
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const emis = (c, e) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: 0, roughness: 0.6, side: DS, envMapIntensity: ENV_IN });
  const shadowy = (l, n = 512) => { // 실내 점광원: 카라반 자체(레이어 2)만 그림자를 드리워 빛이 벽을 넘지 않는다
    l.castShadow = true; l.shadow.mapSize.set(n, n); l.shadow.bias = -0.002; l.shadow.normalBias = 0.02; l.shadow.camera.near = 0.05; l.shadow.camera.layers.set(2); return l;
  };

  // ================= 외피 =================
  const { pts: P, band } = profile(), Pin = inset(P, T);
  const shell = (geo, m) => { const o = new THREE.Mesh(m.map ? worldUV(geo, m.userData.uvScale) : geo, m); o.castShadow = o.receiveShadow = true; G.add(o); inter.occluders.push(o); return o; };
  shell(strip(P, -HW, HW), sage); shell(strip(Pin, -HW + T, HW - T), wall);
  const holeP = [[DOOR.x0, DOOR.x1, DOOR.y0, DOOR.y1, 0.04], ...WIN_PZ.map(w => [...w, 0.1])], holeN = WIN_NZ.map(w => [...w, 0.1]);
  const panel = (pts, holes, z, minY) => {
    const s = new THREE.Shape(pts);
    for (const [x0, x1, y0, y1, r] of holes) s.holes.push(rrPath(x0, x1, Math.max(y0, minY), y1, r));
    const g = new THREE.ShapeGeometry(s, 4); g.translate(0, 0, z); return g;
  };
  shell(panel(P, holeP, HW, 0), sage); shell(panel(P, holeN, -HW, 0), sage);
  shell(panel(Pin, holeP, HW - T, YB + T + 0.02), wall); shell(panel(Pin, holeN, -HW + T, YB + T + 0.02), wall);
  B(XR + T, XF - T, FY - 0.03, FY, -HW + T, HW - T, floor, G); // 바닥

  // 굵은 크림 띠(옆면 윤곽) + 얇은 허리선
  for (const s of [1, -1]) {
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(band.map(v => V(v.x, v.y, s * HW))), 180, 0.08, 6), cream);
    tube.castShadow = true; G.add(tube);
    B(XR + RR, XF - RN, YT + 0.05, YT + 0.1, s * HW - 0.05, s * HW + 0.05, snow, G);
  }
  const line = (x0, x1, z) => B(x0, x1, WY - 0.015, WY + 0.015, z - 0.012, z + 0.012, cream, G);
  line(XR + 0.02, DOOR.x0 - 0.06, HW); line(DOOR.x1 + 0.06, XF - 0.02, HW); line(XR + 0.02, XF - 0.02, -HW);
  B(XF - 0.012, XF + 0.012, WY - 0.012, WY + 0.012, -HW + 0.08, HW - 0.08, cream, G);
  B(XR - 0.012, XR + 0.012, WY - 0.012, WY + 0.012, -HW + 0.08, HW - 0.08, cream, G);

  // 창문(알루미늄 테 + 유리 + 가운데 창살) + 실내 커튼
  const curtainMat = fab(C.curtain, { side: DS });
  function windowAt([x0, x1, y0, y1], s) {
    const b = 0.07, r = 0.1, sh = rrPath(x0 - b, x1 + b, y0 - b, y1 + b, r + b, THREE.Shape);
    sh.holes.push(rrPath(x0, x1, y0, y1, r));
    const g = new THREE.ExtrudeGeometry(sh, { depth: T + 0.05, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, s > 0 ? HW - T - 0.01 : -HW - 0.04); G.add(new THREE.Mesh(g, alu));
    const gl = new THREE.Mesh(new THREE.ShapeGeometry(rrPath(x0, x1, y0, y1, r, THREE.Shape), 4), glass); gl.position.z = s * (HW - T / 2); G.add(gl);
    B((x0 + x1) / 2 - 0.012, (x0 + x1) / 2 + 0.012, y0, y1, s * (HW - T / 2) - 0.015, s * (HW - T / 2) + 0.015, alu, G);
  }
  function curtain([x0, x1, y0, y1], s) {
    const z = s * (HW - T - 0.04), grp = group(), w = (x1 - x0) / 2 + 0.06, h = y1 - y0 + 0.16;
    const halves = [0, 1].map(k => {
      const g = new THREE.PlaneGeometry(w, h, 8, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, (Math.round((p.getX(i) + w / 2) / w * 8) % 2) * 0.03 * -s); // 주름
      g.translate(k ? -w / 2 : w / 2, 0, 0); g.computeVertexNormals();
      const m = new THREE.Mesh(g, curtainMat); m.position.set(k ? x1 + 0.03 : x0 - 0.03, (y0 + y1) / 2, z); grp.add(m); return m;
    });
    const pick = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), hidden); pick.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); grp.add(pick);
    const st = tween(v => halves.forEach(m => (m.scale.x = 1 - 0.78 * v)), 1); // 1 = 걷힘
    inter.add(grp, () => st.t ? '커튼 치기' : '커튼 걷기', () => { flip(st); sfx('curtain'); });
  }
  WIN_PZ.forEach(w => { windowAt(w, 1); curtain(w, 1); });
  WIN_NZ.forEach(w => { windowAt(w, -1); curtain(w, -1); });

  // 출입문(뒤쪽 가장자리에 손잡이, 앞쪽 경첩, 바깥으로 열림)
  const doorG = group(); doorG.position.set(DOOR.x1, 0, HW);
  const dw = DOOR.x1 - DOOR.x0 - 0.02, dwin = [-0.655, -0.275, 2.0, 2.6];
  const ds = rrPath(-dw - 0.01, -0.01, DOOR.y0 + 0.01, DOOR.y1 - 0.01, 0.04, THREE.Shape); ds.holes.push(rrPath(...dwin, 0.06));
  const dg = new THREE.ExtrudeGeometry(ds, { depth: 0.05, bevelEnabled: false }); dg.translate(0, 0, -0.05);
  const doorMesh = new THREE.Mesh(dg, paint(C.sage)); doorMesh.castShadow = true; doorG.add(doorMesh);
  const gs = rrPath(dwin[0] - 0.035, dwin[1] + 0.035, dwin[2] - 0.035, dwin[3] + 0.035, 0.09, THREE.Shape); gs.holes.push(rrPath(...dwin, 0.06));
  const gk = new THREE.ExtrudeGeometry(gs, { depth: 0.06, bevelEnabled: false }); gk.translate(0, 0, -0.055); doorG.add(new THREE.Mesh(gk, rubber));
  const dglass = new THREE.Mesh(new THREE.ShapeGeometry(rrPath(...dwin, 0.06, THREE.Shape)), new THREE.MeshStandardMaterial({ color: 0x1a1f22, transparent: true, opacity: 0.8, roughness: 0.1, side: DS }));
  dglass.position.z = -0.025; doorG.add(dglass);
  B(-0.88, -0.855, 1.62, 1.88, 0, 0.03, alu, doorG); B(-0.88, -0.855, 1.62, 1.88, -0.08, -0.05, alu, doorG); B(-0.83, -0.78, 1.7, 1.8, 0, 0.012, alu, doorG);
  const doorS = tween(v => (doorG.rotation.y = v * 1.55));
  const doorC = col(DOOR.x0, DOOR.x1, HW - 0.1, HW + 0.02), doorO = col(DOOR.x1 - 0.04, DOOR.x1 + 0.06, HW, HW + dw + 0.05, false);
  inter.add(doorG, () => doorS.t ? '문 닫기' : '문 열기', () => { flip(doorS); doorC.on = !doorS.t; doorO.on = !!doorS.t; sfx('door'); });
  B(DOOR.x0 - 0.05, DOOR.x0, DOOR.y0, DOOR.y1 + 0.05, HW - T - 0.01, HW + 0.02, cream, G);
  B(DOOR.x1, DOOR.x1 + 0.05, DOOR.y0, DOOR.y1 + 0.05, HW - T - 0.01, HW + 0.02, cream, G);
  B(DOOR.x0 - 0.05, DOOR.x1 + 0.05, DOOR.y1, DOOR.y1 + 0.05, HW - T - 0.01, HW + 0.02, cream, G);
  // 발판
  B(0.5, 1.37, 0.36, 0.42, HW + 0.04, HW + 0.46, pbr('metal_plate', { color: 0x8a8c8e, metalness: 0.9 }, 0.6), G); B(0.52, 1.35, 0.42, 0.435, HW + 0.06, HW + 0.44, snow, G);
  rod(V(0.6, 0.39, HW + 0.05), V(0.6, YB, HW - 0.1), 0.02, steel, G); rod(V(1.27, 0.39, HW + 0.05), V(1.27, YB, HW - 0.1), 0.02, steel, G);
  // 문 옆 외등
  const extMat = emis(0xfff2c0, 0xffd98a), extG = group();
  B(0.07, 0.37, 2.55, 2.69, HW, HW + 0.05, cream, extG); B(0.1, 0.34, 2.58, 2.66, HW + 0.05, HW + 0.065, extMat, extG);
  const extL = new THREE.SpotLight(0xffd9a0, 0, 16, 1.05, 0.7, 2); extL.position.set(0.22, 2.5, HW + 0.12); extL.target.position.set(0.9, 0, HW + 2.4);
  extL.castShadow = true; extL.shadow.mapSize.set(1024, 1024); extL.shadow.bias = -0.0005; extL.shadow.camera.layers.set(2); G.add(extL, extL.target);
  const extS = tween(v => { extMat.emissiveIntensity = v * 1.5; extL.intensity = v * 25; }, 1);
  inter.add(extG, () => extS.t ? '외등 끄기' : '외등 켜기', () => { flip(extS); sfx('click'); });

  // 바퀴 + 크림 펜더
  for (const s of [1, -1]) {
    const wz = s * (HW + 0.06);
    cyl(0.425, 0.425, 0.28, 16, rubber, 0, 0.4, wz, G).rotation.x = Math.PI / 2;
    const ww = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 4, 16), cream); ww.position.set(0, 0.4, wz + s * 0.141); G.add(ww);
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), alu);
    hub.scale.y = 0.45; hub.rotation.x = s * Math.PI / 2; hub.position.set(0, 0.4, wz + s * 0.14); G.add(hub);
    cyl(0.04, 0.04, 0.05, 8, alu, 0, 0.4, wz + s * 0.27, G).rotation.x = Math.PI / 2;
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.2, 16, 1, true, Math.PI / 2, Math.PI), creamDS);
    cover.rotation.x = Math.PI / 2; cover.position.set(0, 0.42, s * (HW + 0.1)); cover.castShadow = true; G.add(cover);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.07, 6, 16, Math.PI), cream); lip.position.set(0, 0.42, s * (HW + 0.2)); G.add(lip);
    const cap = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.05, 4, 10, Math.PI / 2), snow); cap.rotation.z = Math.PI / 4; cap.position.set(0, 0.44, s * (HW + 0.12)); G.add(cap);
    col(-0.7, 0.7, s > 0 ? HW : -HW - 0.32, s > 0 ? HW + 0.32 : -HW);
    B(XR + 0.2, XF, 0.62, 0.72, s * 0.8 - 0.05, s * 0.8 + 0.05, steel, G); // 섀시
  }
  // 범퍼, 반사경, 작은 부속
  B(XR - 0.08, XR + 0.1, 0.62, 0.78, -0.65, 0.65, rubber, G);
  const reflM = mat(C.refl, { emissive: 0x401010, roughness: 0.4 });
  const refl = (x, y, z, ax) => { const r = cyl(0.07, 0.07, 0.02, 8, reflM, x, y, z, G); ax === 'z' ? (r.rotation.x = Math.PI / 2) : (r.rotation.z = Math.PI / 2); };
  for (const s of [1, -1]) { refl(XR + 0.15, 1.0, s * (HW + 0.01), 'z'); refl(XF - 0.15, 1.0, s * (HW + 0.01), 'z'); refl(XF - 0.45, 0.95, s * (HW + 0.01), 'z'); refl(XR - 0.01, 1.05, s * 0.95, 'x'); }
  refl(XF + 0.01, 1.0, 1.0, 'x');
  cyl(0.06, 0.06, 0.03, 8, rubber, -0.55, 1.25, HW + 0.01, G).rotation.x = Math.PI / 2;
  const ap = rrPath(-1.85, -1.51, 0.95, 1.6, 0.06, THREE.Shape); ap.holes.push(rrPath(-1.835, -1.525, 0.965, 1.585, 0.05));
  const apg = new THREE.ExtrudeGeometry(ap, { depth: 0.01, bevelEnabled: false }); apg.translate(0, 0, HW); G.add(new THREE.Mesh(apg, cream));
  // 지붕 환기구 + 지붕 눈
  B(XR + RR, XF - RN, YT, YT + 0.05, -HW + 0.08, HW - 0.08, snow, G);
  const vx = XR + 0.2 * (XF - XR), vz = HW - 0.3 * 2 * HW;
  B(vx - 0.5, vx + 0.5, YT + 0.03, YT + 0.13, vz - 0.32, vz + 0.32, mat(C.vent, { roughness: 0.5 }), G);
  B(vx - 0.38, vx + 0.38, YT + 0.13, YT + 0.15, vz - 0.22, vz + 0.22, mat(0xf2f2ec), G);

  // A자 견인봉, 커플러, 체인, 잭, 프로판 탱크
  const tip = V(XF + 0.92, 0.6, 0);
  rod(V(XF - 0.2, 0.6, 0.6), tip, 0.04, steel, G); rod(V(XF - 0.2, 0.6, -0.6), tip, 0.04, steel, G);
  rod(V(XF + 0.3, 0.6, 0.33), V(XF + 0.3, 0.6, -0.33), 0.03, steel, G);
  B(XF + 0.85, XF + 1.08, 0.55, 0.7, -0.07, 0.07, mat(0x2a2b2c), G);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat(0x2a2b2c)); ball.position.set(XF + 1.02, 0.72, 0); G.add(ball);
  for (let i = 0; i <= 8; i++) {
    const u = i / 8, l = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 4, 8), alu);
    l.position.set(XF + 0.93 + 0.03 * Math.sin(u * Math.PI), 0.55 - 0.32 * Math.sin(u * Math.PI), -0.05 + 0.1 * u); l.rotation.set(i % 2 ? Math.PI / 2 : 0, i % 2 ? 0 : Math.PI / 2, 0); G.add(l);
  }
  const jx = XF + 0.62, jz = 0.12;
  cyl(0.03, 0.03, 0.6, 8, alu, jx, 0.32, jz, G); cyl(0.045, 0.045, 0.55, 8, steel, jx, 0.78, jz, G);
  rod(V(jx, 1.0, jz), V(jx + 0.15, 1.0, jz), 0.012, steel, G); rod(V(jx + 0.15, 1.0, jz), V(jx + 0.15, 0.9, jz), 0.012, steel, G);
  B(jx - 0.08, jx + 0.08, 0, 0.02, jz - 0.08, jz + 0.08, steel, G);
  const tx = XF + 0.33, tz = 0.33;
  B(tx - 0.25, tx + 0.25, 0.6, 0.64, tz - 0.25, tz + 0.25, rubber, G);
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 10), mat(C.tank, { roughness: 0.5 })); tank.position.set(tx, 1.11, tz); tank.castShadow = true; G.add(tank);
  for (const y of [0.9, 1.3]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.015, 4, 16), rubber); r.rotation.x = Math.PI / 2; r.position.set(tx, y, tz); G.add(r); }
  cyl(0.09, 0.09, 0.12, 10, alu, tx, 1.55, tz, G); cyl(0.03, 0.03, 0.06, 6, mat(0x2a2b2c), tx, 1.63, tz, G);

  // 외부 충돌(벽 4면, 문 틈은 비움)
  col(XR - 0.1, XR + T + 0.02, -HW - 0.02, HW + 0.02); col(XF - T - 0.02, XF + 0.05, -HW - 0.02, HW + 0.02);
  col(XR, XF, -HW - 0.03, -HW + T + 0.02); col(XR, DOOR.x0, HW - T - 0.02, HW + 0.03); col(DOOR.x1, XF, HW - T - 0.02, HW + 0.03);
  col(XF, XF + 1.1, -0.65, 0.65); col(XR - 0.12, XR, -0.7, 0.7);
  world.overrides.push((x, z) => x > XR && x < XF && z > -HW && z < HW ? FY : x > DOOR.x0 && x < DOOR.x1 && z >= HW && z < HW + 0.5 ? 0.42 : null);
  world.snowHide = (x, y, z) => x > XR - 0.1 && x < XF + 0.1 && z > -HW - 0.1 && z < HW + 0.1 && y < YT + 0.1;

  // ================= 실내 =================
  // 침실 칸막이 + 미닫이문
  const px = L.part, [bz0, bz1] = L.bedDoor;
  inter.occluders.push(B(px - 0.03, px + 0.03, FY, 2.99, -HW + T, bz0, woodL, G), B(px - 0.03, px + 0.03, FY, 2.99, bz1, HW - T, woodL, G),
    B(px - 0.03, px + 0.03, FY + 1.65, 2.99, bz0, bz1, woodL, G));
  col(px - 0.03, px + 0.03, -HW, bz0); col(px - 0.03, px + 0.03, bz1, HW);
  const slideG = group();
  B(px + 0.035, px + 0.06, FY + 0.01, FY + 1.64, bz0, bz1, wood, slideG); B(px + 0.06, px + 0.075, FY + 0.7, FY + 0.95, bz1 - 0.12, bz1 - 0.08, woodD, slideG);
  const slideS = tween(v => (slideG.position.z = v * 0.78)), slideC = col(px - 0.03, px + 0.07, bz0, bz1);
  inter.add(slideG, () => slideS.t ? '미닫이문 닫기' : '미닫이문 열기', () => { flip(slideS); slideC.on = !slideS.t; sfx('curtain'); });

  // 침대
  const [bx0, bx1, bzA, bzB] = L.bed;
  B(bx0, bx1, FY, FY + 0.3, bzA, bzB, woodD, G);
  const mattress = B(bx0 + 0.02, bx1 - 0.02, FY + 0.3, FY + 0.48, bzA + 0.02, bzB - 0.02, fab(C.white), G);
  B(bx0 + 0.01, bx1 - 0.01, FY + 0.48, FY + 0.52, bzA + 0.55, bzB - 0.01, fab(C.blue), G);
  const bm = (bx0 + bx1) / 2;
  B(bx0 + 0.08, bm - 0.03, FY + 0.48, FY + 0.6, bzA + 0.08, bzA + 0.4, fab(C.blanket), G); B(bm + 0.03, bx1 - 0.08, FY + 0.48, FY + 0.6, bzA + 0.08, bzA + 0.4, fab(C.blanket), G);
  inter.add(mattress, () => '눕기', seat(bm, FY + 0.72, bzA + 0.5, Math.PI, 0.62)); // 발치 위 천장 TV를 보는 각도
  col(bx0, bx1, bzA, bzB);
  // 책장 + 책
  B(-1.93, -1.75, FY + 1.2, FY + 1.225, -1.2, 0.2, woodD, G);
  [C.blue, C.terra, C.sage, C.cream, C.coral, C.woodD].forEach((c, i) => {
    const h = 0.19 + (i % 3) * 0.025, z = -1.1 + i * 0.065;
    const m = B(-1.92, -1.77, FY + 1.225, FY + 1.225 + h, z - 0.022, z + 0.022, imat(c), G), b = BOOKS[i];
    if (!b) return;
    const item = { type: 'book', name: `책: ${b.title}`, mesh: m, home: homeOf(m), useLabel: () => '책 읽기', use: () => ctx.ui.openBook(b) };
    inter.add(m, () => inter.hand ? null : `책 꺼내기 (${b.title})`, () => inter.pick(item));
  });
  // 책상 + 스툴 + 스탠드 + 노트북
  const [dx0, dx1, dz0, dz1] = L.desk;
  B(dx0, dx1, FY + 0.72, FY + 0.75, dz0, dz1, wood, G); B(dx0, dx0 + 0.03, FY, FY + 0.72, dz0, dz1, wood, G); B(dx1 - 0.03, dx1, FY, FY + 0.72, dz0, dz1, wood, G);
  col(dx0, dx1, dz0, HW);
  const [stx, stz] = L.stool;
  cyl(0.17, 0.17, 0.04, 16, fab(C.terra), stx, FY + 0.45, stz, G);
  for (let i = 0; i < 3; i++) { const a = i * 2.094; rod(V(stx + Math.cos(a) * 0.1, FY + 0.43, stz + Math.sin(a) * 0.1), V(stx + Math.cos(a) * 0.15, FY, stz + Math.sin(a) * 0.15), 0.015, woodD, G); }
  col(stx - 0.17, stx + 0.17, stz - 0.17, stz + 0.17);
  const lampG = group(), lampMat = emis(C.cream, 0xffc27a);
  const LX = -1.3, LZ = 1.27; // 노트북이 커져서 스탠드를 책상 앞쪽 모서리로 옮김
  cyl(0.06, 0.07, 0.03, 16, woodD, LX, FY + 0.765, LZ, lampG); rod(V(LX, FY + 0.78, LZ), V(LX, FY + 1.05, LZ), 0.01, alu, lampG);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.15, 16, 1, true), lampMat); shade.position.set(LX, FY + 1.1, LZ); lampG.add(shade);
  const lampL = shadowy(new THREE.PointLight(0xffc890, 0, 5, 2)); lampL.position.set(LX, FY + 1.05, LZ); G.add(lampL);
  const lampS = tween(v => { lampL.intensity = 4 * v; lampMat.emissiveIntensity = 0.9 * v; }, 1);
  inter.add(lampG, () => lampS.t ? '스탠드 끄기' : '스탠드 켜기', () => { flip(lampS); sfx('click'); });
  const lapG = group(), lapM = imat(0xc9ccd0, { metalness: 0.3, roughness: 0.5 });
  B(-1.72, -1.375, FY + 0.75, FY + 0.777, 0.76, 1.24, lapM, lapG); // 노트북 1.5배(본체 34.5 x 48cm)
  const lid = new THREE.Group(); lid.position.set(-1.72, FY + 0.777, 1.0); lid.rotation.z = 0.25; lapG.add(lid);
  B(-0.018, 0, 0, 0.3225, -0.24, 0.24, lapM, lid);
  inter.add(lapG, () => ctx.laptop && !inter.hand ? '노트북 사용' : null, () => ctx.laptop.open());

  // 샤워부스
  const [hx0, hx1, hz0, hz1] = L.shower;
  const frost = new THREE.MeshStandardMaterial({ color: 0xeef4f8, transparent: true, opacity: 0.45, roughness: 0.3, side: DS, depthWrite: false });
  B(hx0, hx1, FY, FY + 0.05, hz0, hz1, imat(C.white), G);
  B(hx1 - 0.02, hx1, FY, FY + 2.0, hz0, hz1, frost, G); B(hx0, hx0 + 0.1, FY, FY + 2.0, hz1 - 0.02, hz1, frost, G); B(hx1 - 0.1, hx1, FY, FY + 2.0, hz1 - 0.02, hz1, frost, G);
  B(hx0, hx1, FY + 2.0, FY + 2.03, hz1 - 0.025, hz1 + 0.005, alu, G);
  col(hx1 - 0.03, hx1 + 0.02, hz0, hz1); col(hx0, hx0 + 0.1, hz1 - 0.03, hz1 + 0.01); col(hx1 - 0.1, hx1, hz1 - 0.03, hz1 + 0.01);
  const sdG = group(), sdw = hx1 - hx0 - 0.2; sdG.position.set(hx1 - 0.1, 0, hz1 - 0.01);
  B(-sdw, 0, FY + 0.05, FY + 2.0, -0.01, 0.01, frost, sdG); B(-sdw + 0.03, -sdw + 0.05, FY + 0.9, FY + 1.2, 0.01, 0.04, alu, sdG);
  const sdS = tween(v => (sdG.rotation.y = v * 1.5)), sdC = col(hx0 + 0.1, hx1 - 0.1, hz1 - 0.03, hz1 + 0.01), sdO = col(hx1 - 0.13, hx1 - 0.07, hz1, hz1 + sdw, false);
  inter.add(sdG, () => sdS.t ? '샤워부스 문 닫기' : '샤워부스 문 열기', () => { flip(sdS); sdC.on = !sdS.t; sdO.on = !!sdS.t; sfx('door'); });
  rod(V(0.34, 2.6, -HW + T), V(0.34, 2.6, -1.1), 0.012, alu, G); cyl(0.06, 0.04, 0.03, 10, alu, 0.34, 2.58, -1.08, G);
  const knob = cyl(0.035, 0.035, 0.04, 8, imat(C.coral), 0.55, FY + 1.05, -HW + T + 0.02, G); knob.rotation.x = Math.PI / 2;
  let showerOn = false;
  inter.add(knob, () => showerOn ? '샤워 끄기' : '샤워 켜기', () => { showerOn = !showerOn; sfx('click'); });
  const DN = 30, dropArr = new Float32Array(DN * 6), dropY = new Float32Array(DN), dropXZ = [];
  for (let i = 0; i < DN; i++) { dropY[i] = FY + 0.05 + Math.random() * (2.55 - FY); dropXZ.push([0.34 + (Math.random() - 0.5) * 0.18, -1.08 + (Math.random() - 0.5) * 0.18]); }
  const dropGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dropArr, 3));
  const drops = new THREE.LineSegments(dropGeo, new THREE.LineBasicMaterial({ color: 0xd8ecf8, transparent: true, opacity: 0.7 }));
  drops.frustumCulled = false; drops.visible = false; G.add(drops);

  // 김(증기) 스프라이트
  function steamer(n, ox, oy, oz, spread, size, rise) {
    const ps = Array.from({ length: n }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ctx.tex.soft, transparent: true, opacity: 0, depthWrite: false }));
      s.userData.k = i / n; s.visible = false; G.add(s); return s;
    });
    let a = 0;
    return (dt, on) => {
      a += ((on ? 0.35 : 0) - a) * Math.min(1, dt * 1.5);
      for (const s of ps) {
        s.visible = a > 0.01; if (!s.visible) continue;
        const k = (s.userData.k = (s.userData.k + dt * 0.35) % 1);
        s.material.opacity = a * Math.sin(k * Math.PI);
        s.position.set(ox + Math.sin(k * 9 + s.id) * spread, oy + k * rise, oz + Math.cos(k * 7 + s.id) * spread);
        s.scale.setScalar(size * (0.4 + k));
      }
    };
  }
  const showerSteam = steamer(8, 0.34, FY + 0.6, -0.95, 0.22, 0.7, 1.5);

  // 주방: 조리대, 화구, 주전자, 싱크, 컵 2개, 위 찬장
  const [kx0, kx1, kz0, kz1] = L.counter, top = FY + 0.9;
  B(kx0, kx1, FY, top - 0.04, kz0, kz1, woodL, G); B(kx0 - 0.01, kx1 + 0.01, top - 0.04, top, kz0, kz1 + 0.02, cream, G);
  for (const x of [1.13, 1.5]) B(x - 0.005, x + 0.005, FY + 0.08, top - 0.08, kz1, kz1 + 0.005, woodD, G);
  col(kx0, kx1, -HW, kz1);
  const burnerMat = emis(0x333333, 0xff5a20), panBurner = emis(0x333333, 0xff5a20);
  cyl(0.1, 0.1, 0.012, 16, burnerMat, 1.02, top + 0.006, -1.18, G); cyl(0.1, 0.1, 0.012, 16, panBurner, 1.02, top + 0.006, -0.93, G);
  const kG = group(); kG.position.set(1.02, top + 0.012, -1.18);
  const kb = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.1, 0), V2(0.11, 0.06), V2(0.09, 0.15), V2(0.04, 0.19), V2(0, 0.2)], 8), imat(C.coral)); kb.castShadow = true; kG.add(kb);
  rod(V(0.08, 0.06, 0), V(0.16, 0.15, 0), 0.015, imat(C.coral), kG);
  const kh = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 5, 10, Math.PI), woodD); kh.position.y = 0.18; kG.add(kh);
  const kettle = { state: 'idle', t: 0 };
  inter.add(kG, () => ({ idle: '물 끓이기', heat: '물 끓는 중…', boiled: '물이 끓었어요 · 컵을 골라 보세요' })[kettle.state],
    () => { if (kettle.state === 'idle') { kettle.state = 'heat'; kettle.t = 6; sfx('click'); } });
  const kettleSteam = steamer(5, 1.18, top + 0.17, -1.18, 0.02, 0.12, 0.35);
  B(1.36, 1.74, top - 0.002, top + 0.004, -1.22, -0.88, alu, G);
  const sinkG = group();
  rod(V(1.55, top, -1.27), V(1.55, top + 0.25, -1.27), 0.012, alu, sinkG); rod(V(1.55, top + 0.25, -1.27), V(1.55, top + 0.25, -1.12), 0.012, alu, sinkG);
  cyl(0.025, 0.025, 0.03, 8, imat(C.blue), 1.62, top + 0.05, -1.27, sinkG);
  const stream = cyl(0.007, 0.007, 0.24, 5, new THREE.MeshStandardMaterial({ color: 0xcfe6f5, transparent: true, opacity: 0.6 }), 1.55, top + 0.125, -1.12, G); stream.visible = false;
  let sinkOn = false;
  inter.add(sinkG, () => sinkOn ? '물 잠그기' : '물 틀기', () => { sinkOn = !sinkOn; stream.visible = sinkOn; sfx('click'); });

  function makeCup(kind, color, x, z) {
    const g = group(), cm = imat(color, { side: DS });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.095, 10, 1, true), cm); body.position.y = 0.0475; g.add(body);
    cyl(0.036, 0.036, 0.006, 10, cm, 0, 0.003, 0, g);
    const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.039, 10), imat(kind === 'coffee' ? 0x5a3a28 : 0xb8783a));
    liquid.rotation.x = -Math.PI / 2; liquid.position.y = 0.08; liquid.visible = false; g.add(liquid);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 5, 8, Math.PI), cm); handle.rotation.z = -Math.PI / 2; handle.position.set(0.042, 0.05, 0); g.add(handle);
    g.position.set(x, top, z);
    const item = { type: 'cup', name: kind === 'coffee' ? '커피 머그' : '차 머그', mesh: g, home: homeOf(g), fill: null, sips: 0 };
    item.useLabel = () => item.fill ? '마시기' : null;
    item.use = () => { ctx.ui.warm(); sfx('sip'); if (--item.sips <= 0) { item.fill = null; liquid.visible = false; } };
    const canFill = () => !item.fill && kettle.state === 'boiled';
    inter.add(g, () => inter.hand ? null : canFill() ? (kind === 'coffee' ? '커피 내리기' : '차 우리기') : '컵 들기', () => {
      if (canFill()) { item.fill = kind; item.sips = 3; liquid.visible = true; sfx('pour'); } else inter.pick(item);
    });
  }
  makeCup('coffee', C.blue, 1.25, -1.07); makeCup('tea', C.terra, 1.25, -1.2);

  const [cx0, cx1] = L.cabinet, cz = -1.0, cy0 = 2.25, cy1 = 2.75;
  B(cx0, cx1, cy0, cy0 + 0.02, -HW + T, cz, woodL, G); B(cx0, cx1, cy1 - 0.02, cy1, -HW + T, cz, woodL, G);
  B(cx0, cx0 + 0.02, cy0, cy1, -HW + T, cz, woodL, G); B(cx1 - 0.02, cx1, cy0, cy1, -HW + T, cz, woodL, G);
  for (let i = 0; i < 4; i++) cyl(0.09, 0.09, 0.012, 16, imat(C.white, { roughness: 0.2 }), cx0 + 0.14, cy0 + 0.03 + i * 0.014, -1.17, G);
  cyl(0.05, 0.05, 0.12, 12, imat(C.sage), cx1 - 0.22, cy0 + 0.08, -1.17, G); cyl(0.05, 0.05, 0.12, 12, imat(C.coral), cx1 - 0.08, cy0 + 0.08, -1.17, G);
  const half = (cx1 - cx0) / 2;
  for (const [hx, dir, ang] of [[cx0, 1, -1.4], [cx1, -1, 1.4]]) {
    const g = group(); g.position.set(hx, 0, cz);
    B(dir > 0 ? 0 : -half + 0.005, dir > 0 ? half - 0.005 : 0, cy0, cy1, 0, 0.02, wood, g);
    B(dir > 0 ? half - 0.06 : -half + 0.04, dir > 0 ? half - 0.04 : -half + 0.06, cy0 + 0.05, cy0 + 0.12, 0.02, 0.04, woodD, g);
    const s = tween(v => (g.rotation.y = v * ang));
    inter.add(g, () => s.t ? '찬장 닫기' : '찬장 열기', () => { flip(s); sfx('door'); });
  }


  // ================= 요리: 찬장의 계란·베이컨 → 프라이팬(앞쪽 화구) → 접시 → 먹기 =================
  const eggShell = imat(0xf1e3cc, { roughness: 0.55 });
  const baconTex = canvasTex(128, 32, (g, w, h) => {
    g.fillStyle = '#c4544c'; g.fillRect(0, 0, w, h);
    for (const [y, c, lw] of [[6, '#f3d2c4', 4], [14, '#e79a8c', 2], [20, '#f6dccf', 5], [27, '#d0675d', 2]]) {
      g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.11 + y) * 1.6); g.stroke();
    }
  });
  const baconMat = new THREE.MeshStandardMaterial({ map: baconTex, roughness: 0.45, side: DS, envMapIntensity: ENV_IN });
  // 계란 판(6구, 무한 리필)
  const cartonG = group(), ex = 1.02, ez = -1.25;
  B(ex, ex + 0.17, cy0 + 0.02, cy0 + 0.055, ez - 0.03, ez + 0.085, imat(0xbcae94, { roughness: 1 }), cartonG);
  for (let i = 0; i < 6; i++) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.021, 14, 10), eggShell); e.scale.y = 1.3;
    e.position.set(ex + 0.03 + (i % 3) * 0.055, cy0 + 0.07, ez + (i < 3 ? 0 : 0.055)); e.castShadow = true; cartonG.add(e);
  }
  const makeEgg = () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.021, 14, 10), eggShell); m.scale.y = 1.3;
    return { type: 'egg', name: '계란', mesh: m, onDrop: h => h.mesh.removeFromParent() };
  };
  inter.add(cartonG, () => inter.hand ? null : '계란 꺼내기', () => inter.pick(makeEgg()));
  // 베이컨 팩(무한 리필)
  const packG = group(), bx = 1.24, bz = -1.3;
  B(bx, bx + 0.16, cy0 + 0.02, cy0 + 0.03, bz, bz + 0.17, imat(0xece6da), packG);
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.036).rotateX(-Math.PI / 2), baconMat);
    m.rotation.y = Math.PI / 2; m.position.set(bx + 0.025 + i * 0.037, cy0 + 0.033 + i * 0.002, bz + 0.085); packG.add(m);
  }
  B(bx - 0.003, bx + 0.163, cy0 + 0.02, cy0 + 0.042, bz - 0.003, bz + 0.173, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, roughness: 0.1, envMapIntensity: ENV_IN }), packG);
  const makeBacon = () => ({ type: 'bacon', name: '베이컨', mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.036), baconMat),
    handQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.1, 0.4, 0)), onDrop: h => h.mesh.removeFromParent() });
  inter.add(packG, () => inter.hand ? null : '베이컨 꺼내기', () => inter.pick(makeBacon()));

  // 프라이팬(무쇠) — 앞쪽 화구 위
  const panG = group(); panG.position.set(1.02, top + 0.012, -0.93);
  const iron = imat(0x262626, { metalness: 0.7, roughness: 0.42, side: DS });
  const panM = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0.004), V2(0.1, 0.004), V2(0.114, 0.038), V2(0.12, 0.04), V2(0.108, 0), V2(0, 0)], 40), iron);
  panM.castShadow = panM.receiveShadow = true; panG.add(panM);
  rod(V(-0.08, 0.03, 0.08), V(-0.19, 0.05, 0.19), 0.011, iron, panG); rod(V(-0.17, 0.048, 0.17), V(-0.23, 0.056, 0.23), 0.014, woodD, panG);
  const pan = { on: false, items: [] }, SL = [[0, 0], [0.055, 0.03], [-0.055, 0.03], [0.034, -0.056], [-0.034, -0.056]];
  const glue = (m, ref) => m.traverse(o => (o.layers.mask = ref.layers.mask)); // 붙는 부모와 같은 레이어로
  function addFood(kind) {
    const it = { kind, p: 0 }, g = new THREE.Group();
    if (kind === 'egg') {
      const wg = new THREE.CircleGeometry(0.046, 24), wp = wg.attributes.position;
      for (let i = 1; i < wp.count; i++) { const k = 1 + 0.16 * Math.sin(i * 1.7 + Math.random()) * Math.sin(i * 0.55); wp.setXY(i, wp.getX(i) * k, wp.getY(i) * k); }
      it.white = new THREE.MeshStandardMaterial({ color: 0xd9e2d2, transparent: true, opacity: 0.45, roughness: 0.12, envMapIntensity: ENV_IN });
      it.edge = new THREE.MeshStandardMaterial({ color: 0x9a6430, transparent: true, opacity: 0, roughness: 0.85, envMapIntensity: ENV_IN });
      const w = new THREE.Mesh(wg, it.white); w.rotation.x = -Math.PI / 2; w.position.y = 0.003; g.add(w);
      const e = new THREE.Mesh(wg, it.edge); e.rotation.x = -Math.PI / 2; e.scale.setScalar(1.07); e.position.y = 0.0025; g.add(e);
      it.yolk = new THREE.MeshStandardMaterial({ color: 0xffa612, roughness: 0.12, envMapIntensity: ENV_IN });
      const y = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), it.yolk); y.scale.y = 0.7; y.position.set(0.006, 0.003, -0.004); g.add(y);
    } else {
      it.mat = baconMat.clone(); it.geo = new THREE.PlaneGeometry(0.13, 0.034, 16, 1).rotateX(-Math.PI / 2); it.seed = Math.random() * 6;
      g.add(new THREE.Mesh(it.geo, it.mat)); g.children[0].position.y = 0.006;
    }
    const s = SL[pan.items.length]; g.position.set(s[0], 0.004, s[1]); g.rotation.y = Math.random() * Math.PI;
    panG.add(g); glue(g, panG); it.mesh = g; pan.items.push(it);
  }
  function cookVis(it) {
    const k = Math.min(1, it.p);
    if (it.kind === 'egg') {
      it.white.opacity = 0.45 + 0.55 * ss(0, 0.6, k); it.white.color.setRGB(0.85 + 0.15 * k, 0.88 + 0.12 * k, 0.82 + 0.15 * k);
      it.white.roughness = 0.12 + 0.5 * k; it.edge.opacity = 0.9 * ss(0.55, 1, it.p); it.yolk.roughness = 0.12 + 0.35 * k;
    } else {
      it.mat.color.setRGB(1 - 0.42 * k, 1 - 0.6 * k, 1 - 0.72 * k);
      const p = it.geo.attributes.position; // 익을수록 물결치듯 오그라듦
      for (let i = 0; i < p.count; i++) p.setY(i, Math.max(0, Math.sin(p.getX(i) * 70 + it.seed)) * 0.008 * k);
      p.needsUpdate = true;
    }
  }
  const panSmoke = steamer(6, 1.02, top + 0.06, -0.93, 0.05, 0.16, 0.5);
  // 접시(빈 접시는 들고 다니고, 식탁 슬롯에도 놓을 수 있음)
  const plateG = group(); plateG.position.set(1.25, top, -0.87);
  const plateM = new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0), V2(0.07, 0), V2(0.075, 0.006), V2(0.1, 0.014), V2(0.104, 0.017), V2(0.1, 0.018), V2(0.072, 0.009), V2(0, 0.009)], 40), imat(0xf6f4ee, { roughness: 0.18, side: DS }));
  plateM.castShadow = plateM.receiveShadow = true; plateG.add(plateM);
  const plate = { type: 'plate', name: '접시', mesh: plateG, home: homeOf(plateG), food: [] };
  const eat = () => { plate.food.pop().removeFromParent(); ctx.ui.warm(); sfx('bite'); };
  plate.useLabel = () => plate.food.length ? '먹기' : null; plate.use = eat;
  inter.add(plateG, () => inter.hand ? null : plate.food.length ? '먹기' : '접시 들기', () => plate.food.length ? eat() : inter.pick(plate));
  const cooked = () => pan.items.length > 0 && pan.items.every(i => i.p >= 1);
  const RAW = { egg: '계란 깨서 넣기', bacon: '베이컨 올리기' };
  inter.add(panG, () => {
    const h = inter.hand;
    if (h && RAW[h.type]) return pan.items.length < 5 ? RAW[h.type] : '팬이 가득 찼어요';
    if (h && h.type !== 'plate') return null;
    if (cooked() && !plate.food.length) return '접시에 담기';
    return h ? null : pan.on ? '불 끄기' : '불 켜기';
  }, () => {
    const h = inter.hand;
    if (h && RAW[h.type]) { if (pan.items.length < 5) { inter.take().mesh.removeFromParent(); addFood(h.type); sfx('pick'); } return; }
    if (cooked() && !plate.food.length) { // 담기: 팬의 음식을 접시로 옮기고 불은 끈다
      pan.on = false;
      pan.items.forEach((it, i) => { plateG.add(it.mesh); it.mesh.position.set(SL[i][0] * 0.95, 0.012, SL[i][1] * 0.95); glue(it.mesh, plateG); plate.food.push(it.mesh); });
      pan.items = []; sfx('pour'); return;
    }
    if (!h) { pan.on = !pan.on; sfx('click'); }
  });

  // ================= 침실 천장 TV (노트북 화면과 동기화, 화면 영상은 laptop.js가 붙임) =================
  const tv = (() => {
    const g = group(), w = 0.8, h = 0.45, cx = (bx0 + bx1) / 2, cz = 0.25, cy = 2.45;
    const eye = V(bm, FY + 0.72, bzA + 0.5), q = new THREE.Object3D(); q.position.set(cx, cy, cz); q.lookAt(eye); // 화면 정면(+z)이 누운 눈을 향하게
    g.position.copy(q.position); g.quaternion.copy(q.quaternion);
    const blk = imat(0x111214, { roughness: 0.35, metalness: 0.2 });
    B(-w / 2 - 0.015, w / 2 + 0.015, -h / 2 - 0.015, h / 2 + 0.015, -0.035, -0.002, blk, g);
    rod(V(cx, cy + 0.1, cz - 0.05), V(cx, 2.9, cz - 0.05), 0.015, alu, G); // 천장 거치대
    const t = { group: g, center: V(0, 0, 0), w, h };
    // 누워 있을 때 TV 화면 크게 보기(시야를 TV에 맞춰 확대)
    const lying = () => ctx.player.seated && ctx.player.seatEye?.distanceTo(eye) < 0.01;
    inter.add(g, () => !lying() || inter.hand ? null : ctx.player.fov ? 'TV에서 눈 떼기' : 'TV 화면 크게 보기', () => {
      if (ctx.player.fov) { ctx.player.fov = null; return; }
      ctx.player.focusOn(g.localToWorld(V(0, 0, 0)), w, h);
    });
    return t;
  })();

  // ================= 벽걸이 선반(예전 난로 자리) + 폴라로이드 카메라 + 사진 =================
  const shY = FY + 1.15, sz0 = 1.13, sz1 = HW - T, sx0 = -0.03, sx1 = 0.41;
  B(sx0, sx1, shY - 0.025, shY, sz0, sz1, wood, G);
  for (const x of [sx0 + 0.05, sx1 - 0.05]) { B(x - 0.012, x + 0.012, shY - 0.16, shY - 0.025, sz1 - 0.02, sz1, woodD, G); rod(V(x, shY - 0.15, sz1 - 0.01), V(x, shY - 0.03, sz0 + 0.04), 0.008, woodD, G); }
  const camG = group(); camG.position.set(0.12, shY, 1.24);
  const camBody = imat(0xebe5d8, { roughness: 0.45 }), camBlack = imat(0x1a1a1c, { roughness: 0.3 });
  B(-0.06, 0.06, 0, 0.1, -0.055, 0.065, camBody, camG); B(-0.06, 0.06, 0.012, 0.03, -0.057, -0.054, camBlack, camG); // 사진 나오는 틈
  [0xe5523f, 0xf1a23a, 0xf4d94a, 0x5fb36a, 0x4a8fd1].forEach((c, i) => B(-0.004 + i * 0.008 - 0.016, 0.004 + i * 0.008 - 0.016, 0.034, 0.1, -0.057, -0.054, imat(c, { roughness: 0.4 }), camG));
  const lens = cyl(0.03, 0.032, 0.03, 32, camBlack, -0.018, 0.058, -0.068, camG); lens.rotation.x = Math.PI / 2;
  const lensGlass = new THREE.Mesh(new THREE.CircleGeometry(0.02, 32), new THREE.MeshPhysicalMaterial({ color: 0x223344, roughness: 0.05, metalness: 0.2, clearcoat: 1, envMapIntensity: ENV_IN }));
  lensGlass.position.set(-0.018, 0.058, -0.0835); lensGlass.rotation.y = Math.PI; camG.add(lensGlass);
  const flashMat = emis(0xf4f4f0, 0xffffff); B(0.02, 0.055, 0.075, 0.095, -0.058, -0.055, flashMat, camG);
  B(0.03, 0.05, 0.058, 0.07, -0.058, -0.055, camBlack, camG); // 뷰파인더
  cyl(0.008, 0.008, 0.01, 12, imat(0xd8402f), 0.04, 0.03, -0.06, camG).rotation.x = Math.PI / 2; // 셔터 버튼
  const camItem = { type: 'camera', name: '폴라로이드 카메라', mesh: camG, home: homeOf(camG), handQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0.25, 0)) };
  camItem.useLabel = () => '사진 찍기';
  inter.add(camG, () => inter.hand ? null : '폴라로이드 카메라 들기', () => inter.pick(camItem));

  const shotCam = new THREE.PerspectiveCamera(), flashEl = document.createElement('div');
  flashEl.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .5s;z-index:50';
  document.body.appendChild(flashEl);
  const photoPaper = imat(0xf7f5ef, { roughness: 0.85 }), photoGeo = new THREE.BoxGeometry(0.088, 0.107, 0.0012), imgGeo = new THREE.PlaneGeometry(0.079, 0.079);
  const developing = [];
  let shelfN = 0;
  camItem.use = () => {
    // 지금 보이는 장면(손에 든 물건 레이어 1 제외)을 화면 캔버스에 그린 직후 같은 작업 안에서 정사각형으로 복사
    const r = ctx.renderer, c = document.createElement('canvas'); c.width = c.height = 512;
    shotCam.copy(ctx.camera, false); shotCam.layers.set(0); shotCam.updateMatrixWorld();
    r.render(ctx.scene, shotCam);
    const g2 = c.getContext('2d'), Wd = r.domElement.width, Hd = r.domElement.height, sq = Math.min(Wd, Hd);
    g2.fillStyle = '#000'; g2.fillRect(0, 0, 512, 512);
    g2.drawImage(r.domElement, (Wd - sq) / 2, (Hd - sq) / 2, sq, sq, 0, 0, 512, 512);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const pg = new THREE.Group(), img = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0x000000, roughness: 0.3, color: 0x14120f, envMapIntensity: ENV_IN });
    const paper = new THREE.Mesh(photoGeo, photoPaper); paper.castShadow = true; pg.add(paper);
    const pic = new THREE.Mesh(imgGeo, img); pic.position.set(0, 0.0095, 0.0007); pg.add(pic);
    const photo = { type: 'photo', name: '폴라로이드 사진', mesh: pg, handQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.3, 0.1)) };
    const zoomed = () => pg.parent === ctx.camera && pg.position.x === 0;
    photo.inspect = () => { // 눈앞으로 가져와 크게 보기 <-> 손 위치
      if (zoomed()) { pg.position.set(0.2, -0.2, -0.42); pg.quaternion.copy(photo.handQuat); }
      else { pg.position.set(0, 0, -0.14); pg.quaternion.identity(); }
    };
    photo.onDrop = h => { // 내려놓으면 선반 위에 눕혀 둔다(사진은 사라지지 않음)
      const k = shelfN++ % 6;
      inter.place(h, spot(G, V(sx0 + 0.08 + k * 0.05, shY + 0.001 + k * 0.0013, 1.2 - (k % 2) * 0.03), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, (k - 2.5) * 0.15))));
    };
    photo.stickTo = ray => {
      if (zoomed()) return null;
      for (const hit of ray.intersectObject(G, true)) {
        const o = hit.object;
        if (!o.isMesh || o.material.visible === false || !hit.face || o === pic || o === paper) continue;
        const p = hit.point;
        if (!(p.x > XR + 0.03 && p.x < XF - 0.03 && p.z > -HW + 0.03 && p.z < HW - 0.03 && p.y > FY - 0.05 && p.y < YT)) return null; // 실내만
        return { label: '사진 붙이기', act: () => stick(photo, hit) };
      }
      return null;
    };
    inter.add(pg, () => inter.hand ? null : '사진 집기', () => inter.pick(photo));
    inter.take(); inter.place(camItem, camItem.home); inter.pick(photo); // 카메라는 선반으로, 손에는 막 나온 사진
    developing.push({ m: img, t: 0 });
    flashMat.emissiveIntensity = 6; flashEl.style.transition = 'none'; flashEl.style.opacity = 0.85;
    requestAnimationFrame(() => { flashEl.style.transition = 'opacity .5s'; flashEl.style.opacity = 0; });
    sfx('shutter');
  };
  function stick(photo, hit) {
    inter.take(); const m = photo.mesh, o = hit.object;
    const n = hit.face.normal.clone().transformDirection(o.matrixWorld);
    const f0 = new THREE.Vector3(); ctx.camera.getWorldDirection(f0); if (n.dot(f0) > 0) n.negate(); // 면 방향과 상관없이 보는 쪽으로
    m.removeFromParent(); m.position.copy(hit.point).addScaledVector(n, 0.0015);
    if (Math.abs(n.y) > 0.9) { const f = new THREE.Vector3(); ctx.camera.getWorldDirection(f); m.up.set(f.x, 0, f.z).normalize(); } // 천장/바닥이면 보는 방향을 위로
    m.lookAt(m.position.clone().add(n)); m.up.set(0, 1, 0);
    m.rotateZ((Math.random() - 0.5) * 0.12); // 살짝 삐뚤게
    o.attach(m); inter.setLayer(m, 0); sfx('pick'); // 붙은 물체(찬장 문 등)와 함께 움직임
  }

  // 앞쪽 좌석 + 테이블 + 수납 서랍
  const [qx0, qx1] = L.bench;
  B(qx0, qx1, FY, FY + 0.4, -HW + T, HW - T, wood, G);
  const benchCush = B(qx0, qx1 - 0.08, FY + 0.4, FY + 0.5, -HW + T + 0.02, HW - T - 0.02, fab(C.terra), G);
  B(qx1 - 0.09, qx1, FY + 0.5, FY + 0.95, -HW + T + 0.02, HW - T - 0.02, fab(C.blue), G);
  col(qx0, XF, -HW, HW);
  const [tx0, tx1, tz0, tz1] = L.table, tcx = (tx0 + tx1) / 2, tableG = group();
  B(tx0, tx1, FY + 0.7, FY + 0.74, tz0, tz1, wood, tableG);
  cyl(0.04, 0.05, 0.7, 12, woodD, tcx, FY + 0.35, 0, G);
  col(tx0, tx1, tz0, tz1);
  const tSlots = [spot(tableG, V(tcx - 0.08, FY + 0.74, -0.25), undefined, true), spot(tableG, V(tcx - 0.08, FY + 0.74, 0.25), undefined, true)];
  const drG = group();
  B(qx0 - 0.03, qx0, FY + 0.06, FY + 0.36, 0.62, 0.95, woodL, drG); B(qx0, qx0 + 0.36, FY + 0.06, FY + 0.08, 0.64, 0.93, woodL, drG);
  B(qx0 + 0.02, qx0 + 0.32, FY + 0.08, FY + 0.22, 0.66, 0.91, fab(C.blanket), drG);
  cyl(0.015, 0.015, 0.03, 6, woodD, qx0 - 0.045, FY + 0.22, 0.785, drG).rotation.z = Math.PI / 2;
  const drS = tween(v => (drG.position.x = -0.36 * v)), drC = col(qx0 - 0.4, qx0, 0.62, 0.95, false);
  inter.add(drG, () => inter.hand ? null : drS.t ? '서랍 닫기' : '서랍 열기', () => { flip(drS); drC.on = !!drS.t; sfx('door'); });
  const PUT = { cup: '컵 내려놓기', plate: '접시 내려놓기' };
  inter.add(tableG, () => inter.hand && PUT[inter.hand.type] && tSlots.some(s => !s.item) ? PUT[inter.hand.type] : null,
    () => inter.place(inter.take(), tSlots.find(s => !s.item)));
  inter.add(benchCush, () => '앉기', seat(2.3, FY + 1.15, 0.0, Math.PI / 2, -0.1));

  // 레코드장 + 레코드플레이어 + 레코드 3장
  const [rx0, rx1, rz0, rz1] = L.recCab;
  B(rx0, rx1, FY, FY + 0.7, rz0, rz1, wood, G); col(rx0, rx1, rz0, HW);
  const rpG = group();
  B(1.64, 2.02, FY + 0.7, FY + 0.78, 1.0, 1.31, woodD, rpG);
  const platter = cyl(0.13, 0.13, 0.015, 16, imat(0x55585a), 1.81, FY + 0.79, 1.155, rpG);
  rod(V(1.98, FY + 0.8, 1.04), V(1.88, FY + 0.81, 1.2), 0.006, alu, rpG);
  B(1.47, 1.62, FY + 0.7, FY + 0.72, 1.0, 1.31, woodD, G);
  const recGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.008, 20).rotateZ(Math.PI / 2), labGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.01, 12).rotateZ(Math.PI / 2);
  const flatQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  let playing = null;
  RECORDS.forEach((r, i) => {
    const m = new THREE.Mesh(recGeo, imat(0x222326, { roughness: 0.4 })); m.add(new THREE.Mesh(labGeo, imat([C.coral, C.blue, C.sage][i])));
    m.position.set(1.5 + i * 0.045, FY + 0.87, 1.155); m.castShadow = true; G.add(m);
    const item = { type: 'record', name: `레코드: ${r.name}`, idx: i, mesh: m, home: homeOf(m), handQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)) };
    inter.add(m, () => inter.hand || playing === item ? null : `레코드 집기 (${r.name})`, () => inter.pick(item));
  });
  inter.add(rpG, () => playing ? '레코드 내리기' : inter.hand?.type === 'record' ? '레코드 올리기' : null, () => {
    if (playing) { ctx.audio.stopRecord(); inter.place(playing, playing.home); playing = null; return; }
    playing = inter.take(); inter.place(playing, spot(platter, V(0, 0.012, 0), flatQ)); ctx.audio.playRecord(playing.idx);
  });

  // 식탁 위 펜던트 조명
  const pendG = group(), pendMat = emis(C.cream, 0xffd59a);
  rod(V(1.8, 2.6, 0), V(1.8, 2.9, 0), 0.005, rubber, pendG);
  const pshade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.14, 10, 1, true), pendMat); pshade.position.set(1.8, 2.55, 0); pendG.add(pshade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), pendMat); bulb.position.set(1.8, 2.49, 0); pendG.add(bulb);
  const pendL = shadowy(new THREE.PointLight(0xffd6a0, 0, 7, 2), 1024); pendL.position.set(1.8, 2.4, 0); G.add(pendL);
  // 간접광 흉내: 그림자 없는 약한 빛(반경 2.6m)으로 실내 그늘이 새까맣지 않게
  const bounce = new THREE.PointLight(0xffd2a0, 0, 2.6, 2); bounce.position.set(0.4, 2.3, 0); G.add(bounce);
  const pendS = tween(v => { pendL.intensity = 7 * v; pendMat.emissiveIntensity = v; }, 1);
  inter.add(pendG, () => pendS.t ? '조명 끄기' : '조명 켜기', () => { flip(pendS); sfx('click'); });

  // 고정된 직속 메시(움직이지 않고, 상호작용·가림막이 아니며, 불투명)를 재질별로 하나로 합쳐 그리기 호출을 줄인다
  const buckets = new Map();
  for (const o of [...G.children]) {
    if (!o.isMesh || o.userData.it || inter.occluders.includes(o) || !o.visible || o.material.transparent || o.material.visible === false || Array.isArray(o.material)) continue;
    const k = [o.material.uuid, o.castShadow, o.receiveShadow, Object.keys(o.geometry.attributes).sort().join()].join('|');
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(o);
  }
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map(o => { o.updateMatrix(); const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); return g.applyMatrix4(o.matrix); });
    const merged = mergeGeometries(geos); if (!merged) continue;
    const m = new THREE.Mesh(merged, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow;
    list.forEach(o => o.removeFromParent()); G.add(m);
  }
  G.traverse(o => o.layers.enable(2)); // 실내 점광원 그림자 캐스터
  world.reflectHide.push(G); // 카라반은 호수 반사에 비칠 수 없는 위치
  const P_PAN = V(1.02, top, -0.93), P_SHOWER = V(0.34, 1.8, -0.95), P_SINK = V(1.55, top, -1.05), P_KETTLE = V(1.02, top, -1.18), P_REC = V(1.83, FY + 0.75, 1.15);
  return {
    laptop: { lid, center: V(0.003, 0.161, 0), w: 0.45, h: 0.285, seat: { eye: V(-0.95, FY + 1.18, 1.0), yaw: Math.PI / 2, pitch: -0.3 } },
    tv,
    isInside: p => p.x > XR && p.x < XF && p.z > -HW && p.z < HW,
    sounds: p => ({
      sizzle: pan.on && pan.items.length ? p.distanceTo(P_PAN) : null, shower: showerOn ? p.distanceTo(P_SHOWER) : null,
      sink: sinkOn ? p.distanceTo(P_SINK) : null, kettle: kettle.state === 'heat' ? p.distanceTo(P_KETTLE) : null, record: playing ? p.distanceTo(P_REC) : null,
    }),
    update(dt, t) {
      for (let i = developing.length - 1; i >= 0; i--) { // 폴라로이드 현상: 약 3초에 걸쳐 어둠 속에서 떠오름
        const d = developing[i]; d.t += dt / 3; const k = Math.min(1, d.t) ** 1.5;
        d.m.color.setRGB(0.08 + 0.92 * k, 0.07 + 0.93 * k, 0.06 + 0.94 * k); d.m.emissive.setScalar(0.3 * k); // 어두운 곳에서도 사진이 읽히게 if (d.t >= 1) developing.splice(i, 1);
      }
      if (flashMat.emissiveIntensity > 0) flashMat.emissiveIntensity = Math.max(0, flashMat.emissiveIntensity - dt * 30);
      const a = 1 - Math.exp(-dt * 6);
      for (const s of tw) if (Math.abs(s.t - s.v) > 1e-4) { s.v += (s.t - s.v) * a; s.fn(s.v); }
      if (kettle.state === 'heat' && (kettle.t -= dt) <= 0) { kettle.state = 'boiled'; kettle.t = 90; sfx('whistle'); }
      else if (kettle.state === 'boiled' && (kettle.t -= dt) <= 0) kettle.state = 'idle';
      burnerMat.emissiveIntensity = kettle.state === 'heat' ? 1.2 : 0;
      kettleSteam(dt, kettle.state !== 'idle');
      showerSteam(dt, showerOn);
      drops.visible = showerOn;
      if (showerOn) {
        for (let i = 0; i < DN; i++) {
          if ((dropY[i] -= dt * 4) < FY + 0.05) dropY[i] += 2.55 - FY - 0.05;
          const [x, z] = dropXZ[i]; dropArr.set([x, dropY[i], z, x, dropY[i] + 0.08, z], i * 6);
        }
        dropGeo.attributes.position.needsUpdate = true;
      }
      if (playing) platter.rotation.y += dt * 3.5;
      panBurner.emissiveIntensity = pan.on ? 1.2 : 0;
      if (pan.on) for (const it of pan.items) { it.p = Math.min(1.2, it.p + dt / 18); cookVis(it); }
      panSmoke(dt, pan.on && pan.items.length > 0);
      bounce.intensity = 0.25 * pendS.v + 0.12 * lampS.v;
    },
  };
}
