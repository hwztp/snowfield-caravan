// 진입점: 렌더러(WebGL + CSS3D), 모드(시작/플레이/메뉴/노트북/책), 설정, 메인 루프
import * as THREE from 'three';
import { CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';
import { createWorld, LAKE, lakeE } from './world.js';
import { texConfig } from './textures.js';
import { createPlayer } from './player.js';
import { createInteract } from './interact.js';
import { buildCaravan } from './caravan.js';
import { createLaptop } from './laptop.js';
import { createAudio } from './audio.js';
import { createFootprints } from './footprints.js';
import { createMultiplayer } from './multiplayer.js';

const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch) { document.body.classList.add('touch'); $('startHint').textContent = '탭하여 시작'; $('keysHint').textContent = '왼쪽 조이스틱 이동 · 오른쪽 드래그 시점 · 탭 상호작용 · 👋 손 흔들기'; }
const state = { mode: 'start' };

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0); // 노트북 화면 "구멍"으로 CSS 레이어가 보이도록
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // 프레임당 1회만 갱신(물 반사 렌더가 그림자를 다시 그리지 않게)
renderer.toneMapping = THREE.ACESFilmicToneMapping;
texConfig.anisotropy = Math.min(isTouch ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
$('gl').appendChild(renderer.domElement);
const css = new CSS3DRenderer(); $('css3d').appendChild(css.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.08, 30000);
camera.layers.enable(1); scene.add(camera);

const vol = { master: 0.8, amb: 0.7, music: 0.6 };
const silent = new Proxy({}, { get: () => () => {} }); // 오디오 시작 전/실패 시 대체
const ctx = { scene, camera, renderer, state, isTouch, audio: silent, ui: {} };
ctx.inter = createInteract(ctx);
ctx.world = createWorld(ctx);
ctx.player = createPlayer(ctx);
ctx.caravan = buildCaravan(ctx);
try { ctx.laptop = createLaptop(ctx); } catch (e) { console.error('노트북 초기화 실패', e); }
const prints = createFootprints(scene);
// 네트워크/모델 로딩 실패해도 혼자 플레이는 그대로 동작
createMultiplayer(ctx, n => ($('online').textContent = `접속 ${n}명`)).then(m => (ctx.mp = m), e => { console.error('멀티플레이 연결 실패', e); $('online').textContent = '오프라인'; });

// ---- 모드/패널 ----
ctx.lock = () => { if (isTouch) return; try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch (e) { /* 브라우저가 잠시 거부 */ } };
function setMode(m) { state.mode = m; $('crosshair').classList.toggle('hidden', m !== 'play'); }
ctx.ui.openPanel = (m, id) => { setMode(m); if (document.pointerLockElement) document.exitPointerLock(); $(id).classList.remove('hidden'); };
ctx.ui.closePanel = id => { $(id).classList.add('hidden'); setMode('play'); ctx.lock(); };
ctx.ui.warm = () => { const w = $('warm'); w.style.opacity = 1; clearTimeout(w._t); w._t = setTimeout(() => (w.style.opacity = 0), 1400); };
let book = null, page = 0;
const showPage = () => { $('bookTitle').textContent = book.title; $('bookText').textContent = book.pages[page]; $('bookPage').textContent = `${page + 1} / ${book.pages.length}`; };
ctx.ui.openBook = b => { book = b; page = 0; showPage(); ctx.ui.openPanel('book', 'bookPanel'); };
$('bookPrev').onclick = () => { page = Math.max(0, page - 1); showPage(); };
$('bookNext').onclick = () => { page = Math.min(book.pages.length - 1, page + 1); showPage(); };
$('bookClose').onclick = () => ctx.ui.closePanel('bookPanel');

const openMenu = () => ctx.ui.openPanel('menu', 'menu');
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && state.mode === 'play') openMenu(); });
renderer.domElement.addEventListener('click', () => { if (state.mode === 'play' && !document.pointerLockElement) ctx.lock(); });
$('resume').onclick = () => ctx.ui.closePanel('menu');
$('menuBtn').onclick = openMenu;

// 모바일 전체화면: 브라우저가 풀어버려도(패널·회전·뒤로가기) 다음 탭에서 다시 요청. 아이폰 사파리는 API가 없어 홈 화면 앱으로만 가능
const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
function goFull() {
  const d = document.documentElement;
  if (!isTouch || standalone || document.fullscreenElement || document.webkitFullscreenElement) return;
  try { (d.requestFullscreen?.({ navigationUI: 'hide' }) ?? d.webkitRequestFullscreen?.())?.catch?.(() => {}); } catch (e) { /* 미지원 */ }
}
if (isTouch) addEventListener('touchend', () => { if (state.mode !== 'start') goFull(); });
if (isTouch && !standalone && !document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen)
  $('fsHint').textContent = '전체화면: 공유 버튼 → "홈 화면에 추가" 후 홈 화면 아이콘으로 실행';
$('start').addEventListener('click', () => {
  goFull();
  $('start').classList.add('hidden');
  try { ctx.audio = createAudio(); ctx.audio.setVolumes(vol); ctx.audio.start(); } catch (e) { console.error('오디오 초기화 실패', e); ctx.audio = silent; }
  if (isTouch) { $('touch').classList.remove('hidden'); ctx.player.initTouch(); }
  setMode('play'); ctx.lock();
});

addEventListener('keydown', e => {
  if (e.code === 'Escape') { if (state.mode === 'laptop') ctx.laptop.close(); else if (state.mode === 'book') ctx.ui.closePanel('bookPanel'); }
  if (state.mode !== 'play' || e.repeat) return;
  if (e.code === 'KeyE') ctx.inter.press();
  if (e.code === 'KeyG') ctx.inter.drop();
  if (e.code === 'KeyR') ctx.inter.inspect();
  if (e.code === 'KeyQ') ctx.mp?.wave();
});
$('prompt').onclick = () => ctx.inter.press();
$('dropBtn').onclick = () => ctx.inter.drop();
$('waveBtn').onclick = () => ctx.mp?.wave();
ctx.player.onTap = () => ctx.inter.press();

// ---- 설정 ----
// 실내 점광원 그림자는 항상 켠다(빛이 벽을 넘지 않게). 품질은 햇빛 그림자·물 반사·풀·해상도만 조절
const QUALITY = [{ pr: 0.75, sun: 0, snow: 1500, water: false, grass: false }, { pr: 1, sun: 2048, snow: 3500, water: true, grass: true }, { pr: 2, sun: 4096, snow: 6000, water: true, grass: true }];
function applyQuality(q) {
  const c = QUALITY[q];
  renderer.setPixelRatio(Math.min(devicePixelRatio, c.pr));
  const sun = ctx.world.sun; sun.castShadow = c.sun > 0;
  if (c.sun && sun.shadow.mapSize.x !== c.sun) { sun.shadow.mapSize.set(c.sun, c.sun); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  sun.shadow.needsUpdate = true;
  ctx.world.setWaterQuality(c.water); ctx.world.nature.grass.visible = c.grass;
  ctx.world.setSnowMax(c.snow);
}
const q0 = isTouch ? 0 : 1; $('quality').value = q0; applyQuality(q0);
$('quality').onchange = e => applyQuality(+e.target.value);
$('snow').oninput = e => (ctx.world.snow = +e.target.value);
document.querySelectorAll('[data-tod]').forEach(b => (b.onclick = () => { ctx.world.tod = +b.dataset.tod; ctx.world.auto = false; $('autoTime').checked = false; }));
$('autoTime').onchange = e => (ctx.world.auto = e.target.checked);
for (const k of ['master', 'amb', 'music']) $('vol_' + k).oninput = e => { vol[k] = +e.target.value; ctx.audio.setVolumes(vol); };
$('bob').onchange = e => (ctx.player.bob = e.target.checked);

// ---- 발자국/발소리 ----
const clock = new THREE.Clock();
ctx.player.onStep = (p, yaw, side) => {
  const snowy = ctx.world.onSnow(p.x, p.z);
  if (snowy) prints.add(p.x, ctx.world.groundAt(p.x, p.z), p.z, yaw, side, clock.elapsedTime);
  ctx.audio.step(snowy ? 'snow' : 'wood');
};

function resize() { renderer.setSize(innerWidth, innerHeight); css.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// 그림자 저장: 점광원·스포트라이트는 처음 한 번 + 상호작용 직후에만 다시 그린다
const cachedLights = [];
scene.traverse(o => { if (o.isLight && o.castShadow && o !== ctx.world.sun) { o.shadow.autoUpdate = false; o.shadow.needsUpdate = true; cachedLights.push(o); } });
let shadowDirty = 0.5; ctx.shadowDirty = (s = 1.2) => (shadowDirty = Math.max(shadowDirty, s));
const fireD = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime, cp = camera.position;
  ctx.player.update(dt);
  ctx.world.update(dt, t);
  ctx.caravan.update(dt, t);
  ctx.inter.update();
  prints.update(t);
  ctx.mp?.update(dt);
  const s = ctx.caravan.sounds(cp);
  ctx.audio.update(dt, t, {
    snow: ctx.world.snow, inside: ctx.caravan.isInside(cp), lakeD: Math.max(0, (lakeE(cp.x, cp.z) - 1) * LAKE.b),
    fires: [{ d: cp.distanceTo(fireD.copy(ctx.world.fire.pos)), level: ctx.world.fire.level }],
    shower: s.shower, sink: s.sink, kettle: s.kettle, record: s.record, sizzle: s.sizzle,
  });
  if (shadowDirty > 0) { shadowDirty -= dt; cachedLights.forEach(l => (l.shadow.needsUpdate = true)); ctx.world.sun.shadow.needsUpdate = true; }
  renderer.shadowMap.needsUpdate = true; // 실제로는 needsUpdate가 켜진 조명만 다시 그린다(조명별 autoUpdate=false)
  renderer.render(scene, camera);
  css.render(scene, camera);
});
