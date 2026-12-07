// 지형(언덕 평야 + 대형 호수 + 설산), 하늘/환경광, 물, 눈, 오로라/별/달/유성, 모닥불, 물안개
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { texSet, pbr, loadTex, worldUV } from './textures.js';
import { createNature } from './nature.js';

export const WATER = -1.5;
export const TREELINE = 900; // 이 높이 아래 산비탈에만 침엽수림
// 호수: 타원 반축 3km x 2km -> 면적 약 18.8km². 평균 수심 530m로 보면 약 10km³ (보이는 건 수면이라 깊이는 근거리만 표현)
export const LAKE = { x: 0, z: 2022, a: 3000, b: 2000 }; // 가까운 호숫가는 카라반에서 약 20m
export const FIRE = { x: 3.6, z: 6.4 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---- 공통 재질/도형 도우미 ----
const _m = new Map();
export function mat(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!_m.has(k)) _m.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o }));
  return _m.get(k);
}
const prep = (geo, m) => (m.map ? worldUV(geo, m.userData.uvScale || 1) : geo);
export function B(x0, x1, y0, y1, z0, z1, m, parent) {
  const o = new THREE.Mesh(prep(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m), m);
  o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  o.castShadow = o.receiveShadow = true; parent.add(o); return o;
}
export function cyl(rt, rb, h, seg, m, x, y, z, parent) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
}
export function rod(a, b, r, m, parent, seg = 8) {
  const d = new THREE.Vector3().subVectors(b, a);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), m);
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  o.castShadow = o.receiveShadow = true; parent.add(o); return o;
}

// ---- 노이즈 ----
function hash(x, y) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o) { let s = 0, amp = 0.5, f = 1; for (let i = 0; i < o; i++) { s += amp * vnoise(x * f + i * 17.3, y * f - i * 9.1); f *= 2.03; amp *= 0.5; } return s / (1 - 0.5 ** o); }
function ridged(x, y, o) {
  let s = 0, amp = 0.5, f = 1, w = 1, n;
  for (let i = 0; i < o; i++) { n = 1 - Math.abs(vnoise(x * f + i * 5.7, y * f) * 2 - 1); n *= n * w; w = Math.min(1, n * 2); s += n * amp; f *= 2.1; amp *= 0.5; }
  return s;
}
export const lakeE = (x, z) => Math.hypot((x - LAKE.x) / LAKE.a, (z - LAKE.z) / LAKE.b) + (fbm(x * 0.004, z * 0.004, 3) - 0.5) * 0.03;

export function terrainH(x, z) {
  const r = Math.hypot(x, z);
  let h = fbm(x * 0.006 + 3.1, z * 0.006 - 1.7, 4) * 12 * ss(14, 45, r) * ss(-20, 150, Math.abs(x) * 0.7 - z) // 평야의 완만한 언덕(0~12m), 호수 쪽 시야는 평평하게
    + (fbm(x * 0.03, z * 0.03, 3) - 0.5) * 1.2 * ss(6, 20, r);                   // 잔물결
  const e = lakeE(x, z);
  h += ss(1600, 3500, r) * ss(1.0, 1.4, e) * (ridged(x * 0.00035, z * 0.00035, 4) * 1800 + 120); // 가까워진 만큼 높이·잔주름은 줄여 벽처럼 보이지 않게 // 설산(이전보다 50% 가까이, 호숫가에서 바로 솟음)
  const lake = ss(1.0, 0.975, e);
  return h * (1 - lake) + (WATER - 4 - 60 * ss(0.97, 0.85, e)) * lake;
}

// 눈+바위 혼합 재질(지형/바위 공용). 정점 속성 rock(0=눈, 1=바위)
export function snowRockMat(rockScale = 0.2, forest = false) {
  const snow = texSet('snow_02'), rock = texSet('rock_face');
  const m = new THREE.MeshStandardMaterial({ map: snow.map, normalMap: snow.normalMap, roughnessMap: snow.roughnessMap, roughness: 0.9, color: 0xf2f5f8 });
  m.onBeforeCompile = sh => {
    sh.uniforms.rockMap = { value: rock.map }; sh.uniforms.rockNor = { value: rock.normalMap }; sh.uniforms.rs = { value: rockScale };
    const F = forest ? '#define FOREST\n' : '';
    sh.vertexShader = F + 'attribute float rock;\nvarying float vRock;\n#ifdef FOREST\nattribute float forest;\nvarying float vForest;\n#endif\n'
      + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = rock;\n#ifdef FOREST\nvForest = forest;\n#endif');
    sh.fragmentShader = F + 'uniform sampler2D rockMap;\nuniform sampler2D rockNor;\nuniform float rs;\nvarying float vRock;\n#ifdef FOREST\nvarying float vForest;\n#endif\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 sA = texture2D(map, vMapUv).rgb, sB = texture2D(map, vMapUv * 0.137 + 0.31).rgb;
        diffuseColor.rgb *= mix(mix(sA, sB, 0.5), vec3(dot(texture2D(rockMap, vMapUv * rs).rgb, vec3(0.3, 0.55, 0.15))) * vec3(0.6, 0.63, 0.68), vRock); // 회청색 화강암 톤
        #ifdef FOREST
          // 먼 산비탈의 눈 덮인 침엽수림: 나무 크기(약 5m) 무늬의 짙은 녹색 수관 + 위에 얹힌 눈
          float crown = 0.6 + 0.4 * smoothstep(0.32, 0.6, texture2D(rockMap, vMapUv * 0.9 + 0.17).g);
          float capSnow = smoothstep(0.55, 0.8, texture2D(map, vMapUv * 0.5 + 0.4).r);
          vec3 treeCol = mix(vec3(0.04, 0.06, 0.045), vec3(0.72, 0.77, 0.8), capSnow * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, treeCol, vForest * crown * 0.95);
        #endif`)
      .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        'vec3 mapN = mix(texture2D( normalMap, vNormalMapUv ).xyz, texture2D(rockNor, vNormalMapUv * rs).xyz, vRock) * 2.0 - 1.0;');
  };
  return m;
}

function buildTerrain(N, E) {
  const A = 290 * N / 512; // 중심부 격자 약 1.1m, 바깥으로 갈수록 성기게
  const map = u => Math.sign(u) * (A * Math.abs(u) + (E - A) * Math.abs(u) ** 4);
  const g = new THREE.PlaneGeometry(2, 2, N, N); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = map(p.getX(i)), z = map(p.getZ(i)); p.setXYZ(i, x, terrainH(x, z), z); }
  g.computeVertexNormals();
  const n = g.attributes.normal, uv = new Float32Array(p.count * 2), rock = new Float32Array(p.count), forest = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) / 5; uv[i * 2 + 1] = p.getZ(i) / 5;
    rock[i] = ss(0.6, 0.4, n.getY(i)) * ss(20, 120, p.getY(i)) + ss(-2, -4, p.getY(i)) * 0.6; // 가파른 산비탈 + 물속 바닥
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
    forest[i] = ss(0.36, 0.48, fbm(x * 0.0025 + 3, z * 0.0025, 3)) * ss(TREELINE, TREELINE - 200, y) * ss(0.4, 0.6, n.getY(i))
      * ss(1.03, 1.06, lakeE(x, z)) * ss(900, 2000, Math.hypot(x, z)) * (y > WATER + 1 ? 1 : 0);
  }
  g.setAttribute('forest', new THREE.BufferAttribute(forest, 1));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('rock', new THREE.BufferAttribute(rock, 1));
  const m = new THREE.Mesh(g, snowRockMat(0.25, true)); m.receiveShadow = true; m.frustumCulled = false; return m;
}

function softTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function chair(wood, cloth) {
  const g = new THREE.Group();
  B(-0.28, 0.28, 0.36, 0.42, -0.25, 0.25, wood, g);
  B(-0.26, 0.26, 0.42, 0.48, -0.22, 0.2, cloth, g);
  const back = B(-0.28, 0.28, 0, 0.6, -0.03, 0.03, wood, g); back.position.set(0, 0.72, 0.27); back.rotation.x = 0.25;
  for (const [x, z] of [[-0.24, -0.21], [0.24, -0.21], [-0.24, 0.21], [0.24, 0.21]]) B(x - 0.025, x + 0.025, 0, 0.36, z - 0.025, z + 0.025, wood, g);
  for (const x of [-0.3, 0.3]) { B(x - 0.03, x + 0.03, 0.6, 0.64, -0.25, 0.25, wood, g); B(x - 0.02, x + 0.02, 0.42, 0.6, -0.2, -0.16, wood, g); }
  B(-0.22, 0.22, 0.48, 0.5, -0.18, 0.16, mat(0xf4f6f8, { roughness: 0.95 }), g); // 방석 위 얇은 눈
  return g;
}

// 시간대 키: 0 낮, 1/3 저녁, 2/3 밤 (밤 -> 낮 구간이 새벽)
const KEYS = [
  { elev: 26, az: 160, ldir: null, lc: '#fff2e2', li: 3.2, env: 1.0, exp: 0.5, fog: '#c7d4e2', night: 0 },
  { elev: 1.5, az: 245, ldir: null, lc: '#ffae78', li: 1.6, env: 0.7, exp: 0.7, fog: '#d29e8a', night: 0.12 },
  { elev: -12, az: 75, ldir: [-0.35, 0.65, 0.68], lc: '#9fb3e6', li: 0.32, env: 0.14, exp: 1.25, fog: '#111a2c', night: 1 },
];
const sunVec = (elev, az) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elev), THREE.MathUtils.degToRad(az));
KEYS.forEach(k => { k.sun = sunVec(k.elev, k.az); k.light = k.ldir ? V(...k.ldir).normalize() : k.sun.clone(); k.lc = new THREE.Color(k.lc); k.fog = new THREE.Color(k.fog); });

export function createWorld(ctx) {
  const { scene, camera, inter, renderer } = ctx;
  const W = { colliders: [], overrides: [], snow: 0.4, tod: 0, auto: false, night: 0, snowMax: 3500, snowHide: () => false };
  W.groundAt = (x, z) => { for (const f of W.overrides) { const v = f(x, z); if (v !== null) return v; } return terrainH(x, z); };
  W.onSnow = (x, z) => W.overrides.every(f => f(x, z) === null);
  W.constrain = (p, px, pz) => { // 물에 들어가지 않기, 행동 반경 2.5km
    if (W.groundAt(p.x, p.z) < WATER + 0.15) { p.x = px; p.z = pz; }
    const r = Math.hypot(p.x, p.z); if (r > 2500) { p.x *= 2500 / r; p.z *= 2500 / r; }
  };
  W.setSnowMax = n => (W.snowMax = n);
  ctx.tex = { soft: softTex() };
  scene.fog = new THREE.FogExp2(0xc7d4e2, 0.0003);

  // ---- 빛: 해/달 하나 + 하늘 환경광(PMREM). 반구광은 벽을 통과하므로 쓰지 않음 ----
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 500 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
  sun.shadow.autoUpdate = false; let shTod = -1;
  scene.add(sun, sun.target); W.sun = sun;

  // ---- 지형 ----
  W.terrain = buildTerrain(ctx.isTouch ? 256 : 512, 12000); scene.add(W.terrain);
  W.terrain.matrixAutoUpdate = false; // 고정 물체: 행렬 재계산 제외

  // ---- 하늘(Preetham) + 환경맵 ----
  const sky = new Sky(); sky.scale.setScalar(20000); sky.renderOrder = -1; scene.add(sky);
  const su = sky.material.uniforms;
  su.turbidity.value = 3.5; su.rayleigh.value = 1.4; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.82;
  const envScene = new THREE.Scene(), envSky = new Sky(); envSky.material = sky.material; envSky.scale.setScalar(100); envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envTod = -1;
  const updateEnv = () => { const old = envRT; envRT = pmrem.fromScene(envScene, 0, 0.1, 300); scene.environment = envRT.texture; old?.dispose(); };

  const skyG = new THREE.Group(); scene.add(skyG); // 카메라를 따라다니는 별/달/오로라
  // Preetham 하늘은 해가 지면 갈색으로 탁해져서, 밤에는 짙은 남색 막을 덧씌운다
  const nightVeil = new THREE.Mesh(new THREE.SphereGeometry(9500, 32, 16), new THREE.MeshBasicMaterial({ color: 0x050a18, side: THREE.BackSide, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  nightVeil.renderOrder = -1; skyG.add(nightVeil);
  const starPos = [], r1 = rng(3);
  for (let i = 0; i < 2500; i++) { const v = V(r1() * 2 - 1, r1() * 0.95 + 0.03, r1() * 2 - 1).normalize().multiplyScalar(9000); starPos.push(v.x, v.y, v.z); }
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  skyG.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3)), starMat));
  const moonTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 40, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); g.fillStyle = '#eef1f6'; g.beginPath(); g.arc(64, 64, 40, 0, 7); g.fill();
    const rr = rng(9); g.fillStyle = 'rgba(150,160,175,0.35)';
    for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(44 + rr() * 40, 44 + rr() * 40, 3 + rr() * 8, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, fog: false, depthWrite: false }));
  moon.scale.setScalar(260); moon.position.copy(KEYS[2].light).multiplyScalar(8500); skyG.add(moon);

  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, op: { value: 0 }, c1: { value: new THREE.Color('#4fe0a8') }, c2: { value: new THREE.Color('#7a6cf0') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float time; uniform float op; uniform vec3 c1; uniform vec3 c2; varying vec2 vUv;
      void main(){
        float w = 0.5 + 0.5 * sin(vUv.x * 40.0 + time * 0.3 + sin(vUv.x * 9.0 - time * 0.2) * 2.5);
        float rays = 0.6 + 0.4 * sin(vUv.x * 260.0 + sin(vUv.x * 30.0 + time) * 3.0);
        float fade = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y));
        float edge = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
        gl_FragColor = vec4(mix(c1, c2, vUv.y * 1.2), w * w * rays * fade * edge * op);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  for (let i = 0; i < 3; i++) { // 호수 위(+Z) 하늘에 걸리도록 -> 물에 비침
    const g = new THREE.PlaneGeometry(9000, 2200, 140, 1), p = g.attributes.position;
    for (let j = 0; j < p.count; j++) { const x = p.getX(j), y = p.getY(j); p.setXYZ(j, x, y + 3300 + i * 300, 6500 - i * 600 + 900 * Math.sin(x * 0.0005 + i * 2)); }
    const m = new THREE.Mesh(g, auroraMat); m.rotation.y = (i - 1) * 0.3; m.frustumCulled = false; skyG.add(m);
  }
  const metGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  const metMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const meteorLine = new THREE.Line(metGeo, metMat); meteorLine.frustumCulled = false; skyG.add(meteorLine);
  let metT = 4, met = null;

  // ---- 물: 반사 수면(Water) / 저사양은 환경 반사만 ----
  const wn = loadTex('waternormals.jpg');
  const wGeo = new THREE.PlaneGeometry(LAKE.a * 2 + 600, LAKE.b * 2 + 600);
  const water = new Water(wGeo, { textureWidth: 512, textureHeight: 512, waterNormals: wn, sunDirection: V(0, 1, 0), sunColor: 0xffffff, waterColor: 0x0b2630, distortionScale: 1.6, fog: true });
  water.material.uniforms.ambK = { value: 1 }; // Water.js의 고정 회색(0.1)이 밤에 수면을 밝게 띄워서 시간대에 따라 줄인다
  water.material.fragmentShader = 'uniform float ambK;\n' + water.material.fragmentShader.replace('vec3( 0.1 )', 'vec3( 0.1 * ambK )');
  water.rotation.x = -Math.PI / 2; water.position.set(LAKE.x, WATER, LAKE.z); water.material.uniforms.size.value = 2.5; scene.add(water);
  // 반사 화면에서는 호수에 비칠 수 없는 근경(카라반·모닥불·풀·눈송이 등)을 빼서 다시 그리는 양을 줄인다
  W.reflectHide = [];
  const wBefore = water.onBeforeRender;
  water.onBeforeRender = (...a) => {
    const h = W.reflectHide.filter(o => o.visible); h.forEach(o => (o.visible = false));
    wBefore.apply(water, a); h.forEach(o => (o.visible = true));
  };
  const waterLow = new THREE.Mesh(wGeo, new THREE.MeshStandardMaterial({ color: 0x0d2a33, roughness: 0.06, metalness: 0, normalMap: wn, normalScale: new THREE.Vector2(0.15, 0.15) }));
  waterLow.rotation.x = -Math.PI / 2; waterLow.position.copy(water.position); waterLow.visible = false; scene.add(waterLow);
  W.setWaterQuality = hi => { water.visible = hi; waterLow.visible = !hi; };

  // ---- 내리는 눈 ----
  const SNOW_MAX = 8000, base = new Float32Array(SNOW_MAX * 3), sp = new Float32Array(SNOW_MAX * 3), spd = new Float32Array(SNOW_MAX);
  const r2 = rng(11);
  for (let i = 0; i < SNOW_MAX; i++) { base[i * 3] = 6 + (r2() - 0.5) * 50; base[i * 3 + 1] = r2() * 26 - 5; base[i * 3 + 2] = 7 + (r2() - 0.5) * 50; spd[i] = 0.7 + r2() * 0.6; }
  const snowGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, map: ctx.tex.soft, transparent: true, depthWrite: false, opacity: 0.9 });
  const snowPts = new THREE.Points(snowGeo, snowMat); snowPts.frustumCulled = false; scene.add(snowPts);

  // ---- 호숫가 물안개(카라반 쪽 호안을 따라) ----
  const mistMat = new THREE.SpriteMaterial({ map: ctx.tex.soft, transparent: true, opacity: 0.1, depthWrite: false, color: 0xe8eef4 });
  const r3 = rng(5);
  const mists = Array.from({ length: 36 }, () => {
    const t = -Math.PI / 2 + (r3() - 0.5) * 0.9, k = 0.985 - r3() * 0.03;
    const s = new THREE.Sprite(mistMat), sc = 30 + r3() * 50;
    s.scale.set(sc * 2.2, sc * 0.35, 1);
    s.userData = { t, k, y: WATER + 2 + r3() * 4, w: (r3() - 0.5) * 0.004 }; scene.add(s); return s;
  });

  // ---- 자연물(나무, 풀, 바위, 덤불) ----
  W.nature = createNature(ctx, W);
  W.reflectHide.push(snowPts, ...W.nature.reflectHide);

  // ---- 모닥불: 돌, 장작, 불꽃/연기/불티 입자, 그림자 있는 불빛 ----
  const fireG = new THREE.Group(); fireG.position.set(FIRE.x, terrainH(FIRE.x, FIRE.z), FIRE.z); scene.add(fireG);
  const stoneMat = pbr('rock_face', { color: 0x8c8f92 }, 0.6), bark = pbr('pine_bark', {}, 0.8);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2, g = new THREE.DodecahedronGeometry(0.14, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), n = 0.85 + 0.3 * Math.sin(x * 23 + y * 17 + z * 11 + i); p.setXYZ(k, x * n, y * n * 0.8, z * n); } // 위치 기반 변형(면이 찢어지지 않게)
    g.computeVertexNormals(); worldUV(g, 0.6);
    const s = new THREE.Mesh(g, stoneMat); s.position.set(Math.cos(a) * 0.48, 0.06, Math.sin(a) * 0.48); s.rotation.y = i; s.castShadow = s.receiveShadow = true; fireG.add(s);
  }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; rod(V(Math.cos(a) * 0.34, 0.03, Math.sin(a) * 0.34), V(Math.cos(a) * 0.04, 0.42, Math.sin(a) * 0.04), 0.045, bark, fireG); }
  B(-0.3, 0.3, -0.01, 0.02, -0.3, 0.3, mat(0x1c1612, { roughness: 1 }), fireG); // 재
  const emberMat = new THREE.MeshStandardMaterial({ color: 0x220d05, emissive: 0xff4a10, emissiveIntensity: 1.5, roughness: 1 });
  for (let i = 0; i < 6; i++) { const e = new THREE.Mesh(new THREE.DodecahedronGeometry(0.05), emberMat); e.position.set((r1() - 0.5) * 0.3, 0.03, (r1() - 0.5) * 0.3); fireG.add(e); }
  const fireL = new THREE.PointLight(0xff8a3a, 0, 22, 2); fireL.position.y = 0.6; fireL.castShadow = true;
  fireL.shadow.mapSize.set(512, 512); fireL.shadow.bias = -0.004; fireL.shadow.camera.near = 0.1; fireL.shadow.camera.layers.set(2); fireG.add(fireL);
  const flames = [], smokes = [];
  for (let i = 0; i < 46; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ctx.tex.soft, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: true }));
    s.userData = { age: r1(), life: 0.5 + r1() * 0.5 }; fireG.add(s); flames.push(s);
  }
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ctx.tex.soft, transparent: true, depthWrite: false, color: 0x6d6a68 }));
    s.userData = { age: r1() * 4, life: 3.5 + r1() * 1.5 }; fireG.add(s); smokes.push(s);
  }
  const SP = 30, sparkArr = new Float32Array(SP * 3), sparkV = Array.from({ length: SP }, () => ({ a: r1() * 2, l: 1 + r1() }));
  const sparkGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sparkArr, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffa040, size: 0.03, map: ctx.tex.soft, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  sparks.frustumCulled = false; fireG.add(sparks);
  const cTmp = new THREE.Color(), cY = new THREE.Color(1, 0.85, 0.5), cO = new THREE.Color(1, 0.42, 0.1), cR = new THREE.Color(0.5, 0.1, 0.03);
  W.fire = { level: 0.7, pos: fireG.position };
  inter.add(fireG, () => inter.hand?.type === 'log' ? '장작 넣기' : null, () => {
    inter.take().mesh.removeFromParent(); W.fire.level = Math.min(1, W.fire.level + 0.35); ctx.audio.sfx('log');
  });
  W.colliders.push({ x0: FIRE.x - 0.65, x1: FIRE.x + 0.65, z0: FIRE.z - 0.65, z1: FIRE.z + 0.65 });

  const dl = new THREE.Vector2(LAKE.x - FIRE.x, LAKE.z - FIRE.z).normalize(), pr = new THREE.Vector2(-dl.y, dl.x);
  const cyaw = Math.atan2(-dl.x, -dl.y); // 의자가 불 너머 호수를 바라보게
  const chairWood = pbr('oak_veneer_01', { color: 0xc9a27e }, 0.5), chairCloth = pbr('rough_linen', { color: 0xb5654e }, 0.4);
  const chairs = [];
  for (const o of [-0.8, 0.8]) {
    const x = FIRE.x - dl.x * 1.5 + pr.x * o, z = FIRE.z - dl.y * 1.5 + pr.y * o, y = terrainH(x, z);
    const c = chair(chairWood, chairCloth); c.position.set(x, y, z); c.rotation.y = cyaw; scene.add(c); chairs.push(c);
    inter.add(c, () => '앉기', () => ctx.player.sit(V(x + dl.x * 0.05, y + 1.05, z + dl.y * 0.05), cyaw, -0.12));
    W.colliders.push({ x0: x - 0.35, x1: x + 0.35, z0: z - 0.35, z1: z + 0.35 });
  }
  const lpx = FIRE.x + pr.x * 1.8, lpz = FIRE.z + pr.y * 1.8, pile = new THREE.Group();
  pile.position.set(lpx, terrainH(lpx, lpz), lpz); pile.rotation.y = cyaw; scene.add(pile);
  [[-0.15, 0], [0, 0], [0.15, 0], [-0.075, 1], [0.075, 1], [0, 2]].forEach(([x, r]) => {
    const l = cyl(0.07, 0.07, 0.55, 10, bark, x, 0.07 + r * 0.125, 0, pile); l.rotation.x = Math.PI / 2;
  });
  B(-0.1, 0.1, 0.33, 0.36, -0.2, 0.2, mat(0xf4f6f8, { roughness: 0.95 }), pile);
  inter.add(pile, () => inter.hand ? null : '장작 집기', () => inter.pick(inter.makeLog()));
  W.colliders.push({ x0: lpx - 0.4, x1: lpx + 0.4, z0: lpz - 0.4, z1: lpz + 0.4 });
  [fireG, pile].forEach(g => g.traverse(o => o.layers.enable(2))); // 점광원 그림자에 포함
  W.reflectHide.push(fireG, pile, ...chairs);

  // ---- 시간대 적용 ----
  const cur = { sun: V(0, 1, 0), light: V(0, 1, 0), lc: new THREE.Color(), fog: new THREE.Color() };
  function applyTod(tod) {
    const x = (((tod % 1) + 1) % 1) * 3, i = Math.floor(x) % 3, f = ss(0, 1, x - Math.floor(x)), a = KEYS[i], b = KEYS[(i + 1) % 3];
    const L = p => a[p] + (b[p] - a[p]) * f;
    const elev = L('elev'), az = a.az + (((b.az - a.az + 540) % 360) - 180) * f;
    cur.sun.copy(sunVec(elev, az)); cur.light.lerpVectors(a.light, b.light, f).normalize();
    cur.lc.lerpColors(a.lc, b.lc, f); cur.fog.lerpColors(a.fog, b.fog, f);
    su.sunPosition.value.copy(cur.sun);
    sun.color.copy(cur.lc); sun.intensity = L('li');
    scene.fog.color.copy(cur.fog); scene.environmentIntensity = L('env');
    renderer.toneMappingExposure = L('exp');
    W.night = L('night');
    water.material.uniforms.sunDirection.value.copy(cur.light); water.material.uniforms.sunColor.value.copy(cur.lc).multiplyScalar(Math.min(1, L('li') / 2));
    if (Math.abs(tod - envTod) > 0.004) { envTod = tod; updateEnv(); }
  }

  const tmpV = new THREE.Vector3();
  W.update = (dt, t) => {
    if (W.auto) W.tod = (W.tod + dt / 900) % 1; // 한 바퀴 15분
    applyTod(W.tod);
    scene.fog.density = 0.00004 + 0.0008 * W.snow * W.snow; // 맑은 날엔 건너편 숲이 보이도록 옅게
    const cp = camera.position;
    sky.position.copy(cp); skyG.position.copy(cp);
    // 햇빛 그림자는 저장해 두고, 플레이어가 중심에서 12m 벗어나거나 해가 움직였을 때만 다시 그린다
    const moved = Math.hypot(cp.x - sun.target.position.x, cp.z - sun.target.position.z) > 12;
    if (moved) sun.target.position.set(Math.round(cp.x), 0, Math.round(cp.z));
    if (moved || Math.abs(W.tod - shTod) > 0.002) { shTod = W.tod; sun.position.copy(sun.target.position).addScaledVector(cur.light, 200); sun.shadow.needsUpdate = true; }
    nightVeil.material.opacity = 0.92 * W.night;
    starMat.opacity = W.night * (1 - 0.8 * W.snow);
    moon.material.opacity = W.night * (1 - 0.7 * W.snow);
    auroraMat.uniforms.time.value = t; auroraMat.uniforms.op.value = Math.max(0, W.night - 0.3) / 0.7 * (1 - 0.8 * W.snow);
    water.material.uniforms.time.value += dt * 0.35; water.material.uniforms.ambK.value = 1 - 0.95 * W.night;
    waterLow.material.normalMap.offset.set(t * 0.004, t * 0.003);

    if (W.night > 0.6 && !met && (metT -= dt) < 0) {
      const a = Math.random() * Math.PI * 2;
      met = { p: V(Math.cos(a) * 6000, 4000 + Math.random() * 2000, Math.sin(a) * 6000), d: V(-Math.cos(a) + Math.random() - 0.5, -0.35, -Math.sin(a) + Math.random() - 0.5).normalize(), t: 0 };
      metT = 6 + Math.random() * 10;
    }
    if (met) {
      met.t += dt;
      const head = met.p.clone().addScaledVector(met.d, met.t * 5500), tail = head.clone().addScaledVector(met.d, -900);
      metGeo.attributes.position.array.set([tail.x, tail.y, tail.z, head.x, head.y, head.z]); metGeo.attributes.position.needsUpdate = true;
      metMat.opacity = Math.sin(Math.min(met.t / 0.9, 1) * Math.PI) * W.night;
      if (met.t > 0.9) { met = null; metMat.opacity = 0; }
    }

    // 눈: 카메라 주변 50m 상자에서 순환, 카라반 내부에서는 숨김. 밤에는 어둡게
    const n = Math.floor(W.snowMax * (0.12 + 0.88 * W.snow)), fall = 0.5 + 1.1 * W.snow, wind = 0.3 + 1.4 * W.snow;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      let x = base[k] + (wind + Math.sin(t * 0.7 + i) * 0.3) * dt, y = base[k + 1] - fall * spd[i] * dt, z = base[k + 2] + Math.cos(t * 0.5 + i) * 0.2 * dt;
      if (y < cp.y - 6) y += 26; else if (y > cp.y + 20) y -= 26;
      if (x - cp.x > 25) x -= 50; else if (x - cp.x < -25) x += 50;
      if (z - cp.z > 25) z -= 50; else if (z - cp.z < -25) z += 50;
      base[k] = x; base[k + 1] = y; base[k + 2] = z;
      sp[k] = x; sp[k + 1] = W.snowHide(x, y, z) ? -999 : y; sp[k + 2] = z;
    }
    snowGeo.setDrawRange(0, n); snowGeo.attributes.position.needsUpdate = true;
    snowMat.size = 0.035 + 0.035 * W.snow;
    snowMat.color.setScalar(0.25 + 0.75 * (1 - W.night * 0.85));

    mistMat.opacity = (0.05 + 0.1 * W.night + 0.05 * (1 - Math.abs(W.tod * 3 - 1))) * (1 - 0.5 * W.snow);
    for (const s of mists) {
      const u = s.userData; u.t += u.w * dt;
      s.position.set(LAKE.x + Math.cos(u.t) * LAKE.a * u.k, u.y + Math.sin(t * 0.15 + u.t * 50) * 0.6, LAKE.z + Math.sin(u.t) * LAKE.b * u.k);
    }

    // 모닥불
    W.fire.level = Math.max(0.3, W.fire.level - dt / 200); // 꺼지지 않음(실패 없음)
    const lv = W.fire.level;
    for (const s of flames) {
      const u = s.userData; u.age += dt;
      if (u.age > u.life) { u.age = 0; u.life = 0.45 + Math.random() * 0.5; u.x = (Math.random() - 0.5) * 0.3; u.z = (Math.random() - 0.5) * 0.3; u.vy = 0.5 + Math.random() * 0.5; }
      const k = u.age / u.life, sw = Math.sin(t * 9 + s.id) * 0.04 * k;
      s.position.set((u.x || 0) * (1 - k * 0.7) + sw, 0.08 + k * (u.vy || 0.7) * (0.5 + lv), (u.z || 0) * (1 - k * 0.7) + sw);
      s.scale.set(0.22 * (1 - k * 0.5) * (0.6 + lv * 0.6), 0.36 * (1 - k * 0.4) * (0.6 + lv * 0.6), 1);
      cTmp.copy(k < 0.35 ? cY : cO).lerp(k < 0.35 ? cO : cR, k < 0.35 ? k / 0.35 : (k - 0.35) / 0.65);
      s.material.color.copy(cTmp); s.material.opacity = (1 - k) * 0.75;
    }
    for (const s of smokes) {
      const u = s.userData; u.age += dt; if (u.age > u.life) u.age = 0;
      const k = u.age / u.life;
      s.position.set(Math.sin(t * 0.3 + s.id) * 0.3 * k + k * 0.6, 0.7 + k * 2.6, Math.cos(t * 0.4 + s.id) * 0.3 * k);
      s.scale.setScalar(0.4 + k * 1.6); s.material.opacity = 0.16 * Math.sin(k * Math.PI) * (0.5 + lv * 0.5);
    }
    sparkV.forEach((v, i) => {
      v.a += dt; if (v.a > v.l) { v.a = 0; v.l = 0.8 + Math.random() * 1.4; v.x = (Math.random() - 0.5) * 0.3; v.z = (Math.random() - 0.5) * 0.3; }
      sparkArr.set([(v.x || 0) + Math.sin(v.a * 6 + i) * 0.08 * v.a, 0.2 + v.a * 1.3, (v.z || 0) + Math.cos(v.a * 5 + i) * 0.08 * v.a], i * 3);
    });
    sparkGeo.attributes.position.needsUpdate = true; sparks.material.opacity = 0.4 + lv * 0.6;
    const fl = 0.8 + 0.2 * Math.sin(t * 17) * Math.sin(t * 5.3) + 0.05 * Math.sin(t * 31);
    fireL.intensity = (3 + 6 * lv) * fl; emberMat.emissiveIntensity = (1 + 2 * lv) * fl;

    W.nature.update(dt, t, tmpV.copy(cp));
  };
  return W;
}
