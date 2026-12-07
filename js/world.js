// 지형, 눈, 호수, 하늘(낮/저녁/밤), 오로라, 별, 유성, 모닥불, 물안개
import * as THREE from 'three';

export const LAKE = { x: 15, z: 17, r: 10 };
export const FIRE = { x: 3.6, z: 6.4 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---- 공통 로우폴리 파스텔 헬퍼 (모든 모델이 같은 재질 문법을 쓰도록) ----
const _m = new Map();
export function mat(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!_m.has(k)) _m.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...o }));
  return _m.get(k);
}
export function B(x0, x1, y0, y1, z0, z1, m, parent) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
  o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  o.castShadow = o.receiveShadow = true; parent.add(o); return o;
}
export function cyl(rt, rb, h, seg, m, x, y, z, parent) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
}
export function rod(a, b, r, m, parent) {
  const d = new THREE.Vector3().subVectors(b, a);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), m);
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  o.castShadow = true; parent.add(o); return o;
}

export function terrainH(x, z) {
  let h = (0.35 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09) + 0.2 * Math.sin(x * 0.23 + z * 0.17)
    + 0.08 * Math.sin(z * 0.41 - x * 0.3)) * ss(8, 18, Math.hypot(x, z - 2));
  h += ss(70, 160, Math.hypot(x, z)) * (5 + 3 * Math.sin(Math.atan2(z, x) * 3 + 1));
  const lake = ss(LAKE.r + 2.5, LAKE.r - 1.5, Math.hypot(x - LAKE.x, z - LAKE.z));
  return h * (1 - lake) - 0.8 * lake;
}

function softTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function chair() {
  const g = new THREE.Group(), w = mat(0xc9a27e), d = mat(0x9c7a5c);
  B(-0.28, 0.28, 0.36, 0.42, -0.25, 0.25, w, g);
  B(-0.26, 0.26, 0.42, 0.47, -0.22, 0.2, mat(0xd98e73), g);
  const back = B(-0.28, 0.28, 0, 0.6, -0.03, 0.03, w, g); back.position.set(0, 0.72, 0.27); back.rotation.x = 0.25;
  for (const [x, z] of [[-0.24, -0.21], [0.24, -0.21], [-0.24, 0.21], [0.24, 0.21]]) B(x - 0.025, x + 0.025, 0, 0.36, z - 0.025, z + 0.025, d, g);
  for (const x of [-0.3, 0.3]) { B(x - 0.03, x + 0.03, 0.6, 0.64, -0.25, 0.25, w, g); B(x - 0.02, x + 0.02, 0.42, 0.6, -0.2, -0.16, d, g); }
  return g;
}

const KEYS = [ // 0 낮, 1/3 저녁, 2/3 밤 (밤 -> 낮 구간은 새벽)
  { top: '#86b2dc', bot: '#e2eaf2', sun: '#fff4e6', si: 2.2, hemi: 1.0, sky: '#d6e4f2', gnd: '#cfd6e0', dir: [0.5, 0.75, 0.35], night: 0 },
  { top: '#6b6ea8', bot: '#efb8a2', sun: '#ffae80', si: 1.1, hemi: 0.6, sky: '#c7a6b8', gnd: '#b9a8b4', dir: [0.95, 0.18, -0.15], night: 0.2 },
  { top: '#0a1230', bot: '#1f2d52', sun: '#a9bcff', si: 0.4, hemi: 0.3, sky: '#3a4a7a', gnd: '#1c2238', dir: [-0.4, 0.7, -0.5], night: 1 },
].map(k => ({ ...k, top: new THREE.Color(k.top), bot: new THREE.Color(k.bot), sun: new THREE.Color(k.sun),
  sky: new THREE.Color(k.sky), gnd: new THREE.Color(k.gnd), dir: V(...k.dir).normalize() }));

export function createWorld(ctx) {
  const { scene, camera, inter } = ctx;
  const W = { colliders: [], overrides: [], snow: 0.4, tod: 0, auto: false, night: 0, snowMax: 3500, snowHide: () => false };
  W.groundAt = (x, z) => { for (const f of W.overrides) { const v = f(x, z); if (v !== null) return v; } return terrainH(x, z); };
  W.onSnow = (x, z) => W.overrides.every(f => f(x, z) === null);
  W.constrain = p => {
    const dx = p.x - LAKE.x, dz = p.z - LAKE.z, d = Math.hypot(dx, dz) || 1e-6, m = LAKE.r + 0.6;
    if (d < m) { p.x = LAKE.x + dx / d * m; p.z = LAKE.z + dz / d * m; }
    const r = Math.hypot(p.x, p.z); if (r > 120) { p.x *= 120 / r; p.z *= 120 / r; }
  };
  W.setSnowMax = n => (W.snowMax = n);
  ctx.tex = { soft: softTex() };
  scene.fog = new THREE.Fog(0xe2eaf2, 20, 230);

  // ---- 빛 ----
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 150 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);
  W.sun = sun;

  // ---- 지면 ----
  const gg = new THREE.PlaneGeometry(320, 320, 160, 160); gg.rotateX(-Math.PI / 2);
  const gp = gg.attributes.position;
  for (let i = 0; i < gp.count; i++) gp.setY(i, terrainH(gp.getX(i), gp.getZ(i)));
  gg.computeVertexNormals();
  const ground = new THREE.Mesh(gg, mat(0xeef2f6, { roughness: 0.95 })); ground.receiveShadow = true; scene.add(ground);

  // ---- 하늘 (카메라를 따라다니는 그룹) ----
  const skyG = new THREE.Group(); scene.add(skyG);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = max(vP.y, 0.0); gl_FragColor = vec4(mix(bot, top, pow(h, 0.55)), 1.0);\n#include <colorspace_fragment>\n}',
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), skyMat); sky.renderOrder = -1; skyG.add(sky);

  const starPos = []; const r1 = rng(3);
  for (let i = 0; i < 1400; i++) { const v = V(r1() * 2 - 1, r1() * 0.95 + 0.05, r1() * 2 - 1).normalize().multiplyScalar(420); starPos.push(v.x, v.y, v.z); }
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3)), starMat);
  skyG.add(stars);

  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, op: { value: 0 }, c1: { value: new THREE.Color('#5fe0b0') }, c2: { value: new THREE.Color('#8a7cf0') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float time; uniform float op; uniform vec3 c1; uniform vec3 c2; varying vec2 vUv;
      void main(){
        float w = 0.5 + 0.5 * sin(vUv.x * 18.0 + time * 0.4 + sin(vUv.x * 7.0 - time * 0.25) * 2.0);
        float fade = smoothstep(0.0, 0.15, vUv.y) * (1.0 - smoothstep(0.3, 1.0, vUv.y));
        float edge = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
        gl_FragColor = vec4(mix(c1, c2, vUv.y), w * w * fade * edge * op);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(320, 70, 96, 1), p = g.attributes.position;
    for (let j = 0; j < p.count; j++) { const x = p.getX(j), y = p.getY(j); p.setXYZ(j, x, y + 95 + i * 12, -230 + i * 25 + 35 * Math.sin(x * 0.012 + i * 2)); }
    const m = new THREE.Mesh(g, auroraMat); m.rotation.y = (i - 1) * 0.35; m.frustumCulled = false; skyG.add(m);
  }

  const metGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  const metMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const meteorLine = new THREE.Line(metGeo, metMat); meteorLine.frustumCulled = false; skyG.add(meteorLine);
  let metT = 4, met = null;

  // ---- 내리는 눈 ----
  const SNOW_MAX = 6000, base = new Float32Array(SNOW_MAX * 3), sp = new Float32Array(SNOW_MAX * 3), spd = new Float32Array(SNOW_MAX);
  const r2 = rng(11);
  for (let i = 0; i < SNOW_MAX; i++) { base[i * 3] = 6 + (r2() - 0.5) * 50; base[i * 3 + 1] = r2() * 26 - 5; base[i * 3 + 2] = 7 + (r2() - 0.5) * 50; spd[i] = 0.7 + r2() * 0.6; }
  const snowGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, map: ctx.tex.soft, transparent: true, depthWrite: false, opacity: 0.95 });
  const snowPts = new THREE.Points(snowGeo, snowMat); snowPts.frustumCulled = false; scene.add(snowPts);

  // ---- 얼지 않은 호수 + 물안개 ----
  const lakeGeo = new THREE.RingGeometry(0.01, LAKE.r + 3, 40, 7); lakeGeo.rotateX(-Math.PI / 2);
  const lp = lakeGeo.attributes.position, lakeBase = Float32Array.from(lp.array);
  const lake = new THREE.Mesh(lakeGeo, new THREE.MeshStandardMaterial({ color: 0x86b4c6, roughness: 0.15, metalness: 0.2, flatShading: true, transparent: true, opacity: 0.9 }));
  lake.position.set(LAKE.x, -0.3, LAKE.z); scene.add(lake);
  const mistMat = new THREE.SpriteMaterial({ map: ctx.tex.soft, transparent: true, opacity: 0.15, depthWrite: false });
  const r3 = rng(5);
  const mists = Array.from({ length: 16 }, () => {
    const s = new THREE.Sprite(mistMat), a = r3() * Math.PI * 2, rr = r3() * LAKE.r * 0.85, sc = 5 + r3() * 4;
    s.scale.set(sc * 1.6, sc * 0.5, 1); s.userData = { a, rr, y: -0.05 + r3() * 0.45, w: (r3() - 0.5) * 0.04 }; scene.add(s); return s;
  });

  // ---- 먼 숲 (콜라이더 포함) ----
  const TN = 150, fol = new THREE.InstancedMesh(new THREE.ConeGeometry(1.3, 3.6, 6), mat(0x6f8f7a), TN),
    cap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.85, 1.5, 6), mat(0xf4f7fa), TN),
    trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.22, 0.9, 5), mat(0x8a6a55), TN);
  const r4 = rng(7), dm = new THREE.Object3D();
  for (let n = 0; n < TN;) {
    const a = r4() * Math.PI * 2, r = 28 + r4() * 90, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 6) continue;
    const s = 0.7 + r4() * 0.9, y = terrainH(x, z);
    dm.scale.setScalar(s); dm.rotation.y = r4() * 6;
    dm.position.set(x, y + 0.45 * s, z); dm.updateMatrix(); trunk.setMatrixAt(n, dm.matrix);
    dm.position.set(x, y + 2.4 * s, z); dm.updateMatrix(); fol.setMatrixAt(n, dm.matrix);
    dm.position.set(x, y + 3.45 * s, z); dm.updateMatrix(); cap.setMatrixAt(n, dm.matrix);
    W.colliders.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4 });
    n++;
  }
  scene.add(fol, cap, trunk);

  // ---- 모닥불 + 야외 의자 + 장작더미 ----
  const fireG = new THREE.Group(); fireG.position.set(FIRE.x, terrainH(FIRE.x, FIRE.z), FIRE.z); scene.add(fireG);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13), mat(0xa9adb0));
    s.position.set(Math.cos(a) * 0.45, 0.06, Math.sin(a) * 0.45); s.rotation.set(i, i * 2, 0); s.castShadow = true; fireG.add(s);
  }
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; rod(V(Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.3), V(0, 0.4, 0), 0.04, mat(0x8a6a55), fireG); }
  const flames = [[0xff8a4c, 0.22, 0.6], [0xffb35c, 0.16, 0.48], [0xffe08a, 0.1, 0.34]].map(([c, r, h]) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false }));
    f.userData.h = h; fireG.add(f); return f;
  });
  const fireL = new THREE.PointLight(0xffa060, 0, 16, 2); fireL.position.y = 0.7; fireG.add(fireL);
  W.fire = { level: 0.7, pos: fireG.position };
  inter.add(fireG, () => inter.hand?.type === 'log' ? '장작 넣기' : null, () => {
    inter.take().mesh.removeFromParent(); W.fire.level = Math.min(1, W.fire.level + 0.35); ctx.audio.sfx('log');
  });
  W.colliders.push({ x0: FIRE.x - 0.6, x1: FIRE.x + 0.6, z0: FIRE.z - 0.6, z1: FIRE.z + 0.6 });

  const dl = new THREE.Vector2(LAKE.x - FIRE.x, LAKE.z - FIRE.z).normalize(), pr = new THREE.Vector2(-dl.y, dl.x);
  const cyaw = Math.atan2(-dl.x, -dl.y); // 의자가 불 너머 호수를 바라보게
  for (const o of [-0.8, 0.8]) {
    const x = FIRE.x - dl.x * 1.5 + pr.x * o, z = FIRE.z - dl.y * 1.5 + pr.y * o, y = terrainH(x, z);
    const c = chair(); c.position.set(x, y, z); c.rotation.y = cyaw; scene.add(c);
    inter.add(c, () => '앉기', () => ctx.player.sit(V(x + dl.x * 0.05, y + 1.05, z + dl.y * 0.05), cyaw, -0.12));
    W.colliders.push({ x0: x - 0.35, x1: x + 0.35, z0: z - 0.35, z1: z + 0.35 });
  }
  const lpx = FIRE.x + pr.x * 1.8, lpz = FIRE.z + pr.y * 1.8, pile = new THREE.Group();
  pile.position.set(lpx, terrainH(lpx, lpz), lpz); scene.add(pile);
  [[-0.15, 0], [0, 0], [0.15, 0], [-0.075, 1], [0.075, 1], [0, 2]].forEach(([x, r]) => {
    const l = cyl(0.07, 0.07, 0.55, 6, mat(0x8a6a55), x, 0.07 + r * 0.12, 0, pile); l.rotation.x = Math.PI / 2;
  });
  inter.add(pile, () => inter.hand ? null : '장작 집기', () => inter.pick(inter.makeLog()));
  W.colliders.push({ x0: lpx - 0.35, x1: lpx + 0.35, z0: lpz - 0.35, z1: lpz + 0.35 });

  // ---- 시간대 적용 ----
  const cur = { top: new THREE.Color(), bot: new THREE.Color(), sun: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), dir: V(0, 1, 0) };
  function applyTod(tod) {
    const x = (((tod % 1) + 1) % 1) * 3, i = Math.floor(x) % 3, f = ss(0, 1, x - Math.floor(x)), a = KEYS[i], b = KEYS[(i + 1) % 3];
    for (const k of ['top', 'bot', 'sun', 'sky', 'gnd']) cur[k].lerpColors(a[k], b[k], f);
    cur.dir.lerpVectors(a.dir, b.dir, f).normalize();
    const L = p => a[p] + (b[p] - a[p]) * f;
    skyMat.uniforms.top.value.copy(cur.top); skyMat.uniforms.bot.value.copy(cur.bot); scene.fog.color.copy(cur.bot);
    sun.color.copy(cur.sun); sun.intensity = L('si'); sun.position.copy(cur.dir).multiplyScalar(60);
    hemi.color.copy(cur.sky); hemi.groundColor.copy(cur.gnd); hemi.intensity = L('hemi');
    W.night = L('night');
  }

  W.update = (dt, t) => {
    if (W.auto) W.tod = (W.tod + dt / 600) % 1; // 한 바퀴 10분
    applyTod(W.tod);
    scene.fog.far = 230 - 150 * W.snow;
    skyG.position.copy(camera.position);
    starMat.opacity = W.night;
    auroraMat.uniforms.time.value = t; auroraMat.uniforms.op.value = Math.max(0, W.night - 0.3) / 0.7 * 0.9;

    if (W.night > 0.6 && !met && (metT -= dt) < 0) {
      const a = Math.random() * Math.PI * 2;
      met = { p: V(Math.cos(a) * 250, 160 + Math.random() * 80, Math.sin(a) * 250), d: V(-Math.cos(a) + Math.random() - 0.5, -0.35, -Math.sin(a) + Math.random() - 0.5).normalize(), t: 0 };
      metT = 6 + Math.random() * 10;
    }
    if (met) {
      met.t += dt;
      const head = met.p.clone().addScaledVector(met.d, met.t * 220), tail = head.clone().addScaledVector(met.d, -40), arr = metGeo.attributes.position.array;
      arr.set([tail.x, tail.y, tail.z, head.x, head.y, head.z]); metGeo.attributes.position.needsUpdate = true;
      metMat.opacity = Math.sin(Math.min(met.t / 0.9, 1) * Math.PI) * W.night;
      if (met.t > 0.9) { met = null; metMat.opacity = 0; }
    }

    // 눈: 카메라 주변 50m 상자에서 순환, 카라반 내부에서는 숨김
    const n = Math.floor(W.snowMax * (0.12 + 0.88 * W.snow)), fall = 0.5 + 1.1 * W.snow, wind = 0.3 + 1.2 * W.snow;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      let x = base[k] + (wind + Math.sin(t * 0.7 + i) * 0.3) * dt, y = base[k + 1] - fall * spd[i] * dt, z = base[k + 2] + Math.cos(t * 0.5 + i) * 0.2 * dt;
      if (y < cy - 6) y += 26; else if (y > cy + 20) y -= 26;
      if (x - cx > 25) x -= 50; else if (x - cx < -25) x += 50;
      if (z - cz > 25) z -= 50; else if (z - cz < -25) z += 50;
      base[k] = x; base[k + 1] = y; base[k + 2] = z;
      sp[k] = x; sp[k + 1] = W.snowHide(x, y, z) ? -999 : y; sp[k + 2] = z;
    }
    snowGeo.setDrawRange(0, n); snowGeo.attributes.position.needsUpdate = true;
    snowMat.size = 0.07 + 0.05 * W.snow;

    for (let i = 0; i < lp.count; i++) {
      const x = lakeBase[i * 3], z = lakeBase[i * 3 + 2];
      lp.setY(i, 0.035 * Math.sin(x * 0.9 + t * 1.1) + 0.025 * Math.sin(z * 1.3 - t * 0.8));
    }
    lp.needsUpdate = true; lakeGeo.computeVertexNormals();
    mistMat.opacity = 0.12 + 0.16 * W.night + 0.06 * W.snow;
    for (const s of mists) {
      const u = s.userData; u.a += u.w * dt;
      s.position.set(LAKE.x + Math.cos(u.a) * u.rr, u.y + Math.sin(t * 0.2 + u.a) * 0.08, LAKE.z + Math.sin(u.a) * u.rr);
    }

    W.fire.level = Math.max(0.3, W.fire.level - dt / 200); // 꺼지지 않음(실패 없음)
    const lv = W.fire.level;
    flames.forEach((f, i) => {
      const sy = lv * (0.85 + 0.25 * Math.sin(t * 13 + i * 2) * Math.sin(t * 7.1 + i));
      f.scale.set(lv, sy, lv); f.position.y = f.userData.h * sy / 2 + 0.05; f.rotation.y += dt * (i + 1);
    });
    fireL.intensity = (4 + 8 * lv) * (0.85 + 0.15 * Math.sin(t * 17) * Math.sin(t * 5.3));
  };
  W.update(0, 0);
  return W;
}
