// 멀티플레이: 서버 없이 WebRTC P2P(Trystero, 공개 nostr 릴레이로 연결 중개). 같은 주소를 연 사람끼리 자동 입장.
// 아바타: KayKit Adventurers의 후드 쓴 여행자(CC0, Kay Lousberg) — 걷기/달리기/앉기/환호 애니메이션 포함.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const WEAPONS = ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable'];
const CLIPS = { Idle: 'Unarmed_Idle', Walking: 'Walking_A', Running: 'Running_A', Sitting: 'Sit_Chair_Idle', Wave: 'Cheer' };
const HEIGHT = 1.7, EYE = 1.55, SIT_EYE = 1.05, SEND_HZ = 10;
const room = new URLSearchParams(location.search).get('room') || 'main'; // ?room=이름 으로 따로 놀기

export async function createMultiplayer(ctx, onCount) {
  const { scene, camera } = ctx;
  const [{ joinRoom }, gltf] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm'),
    new GLTFLoader().loadAsync('assets/models/Traveler.glb'),
  ]);
  WEAPONS.forEach(n => gltf.scene.getObjectByName(n)?.removeFromParent()); // 무기 소품 제거(높이 계산 전에)
  const box = new THREE.Box3().setFromObject(gltf.scene), scale = HEIGHT / (box.max.y - box.min.y);

  // identity:'none' → 같은 브라우저의 탭 두 개도 서로 다른 플레이어로 취급
  const net = joinRoom({ appId: 'snowfield-caravan-game-v1', identity: 'none' }, room);
  const me = net.makeUserState('p', { x: 0, y: 0, z: 0, yaw: 0, sit: 0 });
  const wave = net.makeAction('wave');
  const peers = new Map();

  function spawn(id) {
    const root = SkeletonUtils.clone(gltf.scene);
    root.scale.setScalar(scale);
    let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const mat = gltf.scene.getObjectByName('Rogue_Body').material.clone(); // 플레이어마다 옷 색을 살짝 다르게
    mat.color.setHSL((h % 360) / 360, 0.5, 0.82);
    root.traverse(o => {
      if (!o.isMesh) return;
      o.frustumCulled = false; // 스킨 메시 경계상자가 애니메이션을 못 따라가 깜빡이는 것 방지
      o.material = mat;
    });
    const mixer = new THREE.AnimationMixer(root), acts = {};
    for (const [k, clip] of Object.entries(CLIPS)) acts[k] = mixer.clipAction(gltf.animations.find(a => a.name === clip));
    acts.Wave.setLoop(THREE.LoopOnce, 1); acts.Wave.clampWhenFinished = false;
    const p = { root, mixer, acts, cur: null, tgt: new THREE.Vector3(), yaw: 0, sit: 0, prev: new THREE.Vector3(), spd: 0, first: true };
    mixer.addEventListener('finished', e => { if (e.action === acts.Wave) play(p, p.base, 0.3); });
    scene.add(root); peers.set(id, p);
    return p;
  }
  function play(p, name, fade = 0.25) {
    p.base = name === 'Wave' ? p.base : name;
    if (p.cur === name) return;
    const a = p.acts[name]; a.reset().fadeIn(fade).play();
    if (p.cur) p.acts[p.cur].fadeOut(fade);
    p.cur = name;
  }
  function remove(id) { const p = peers.get(id); if (!p) return; scene.remove(p.root); p.mixer.stopAllAction(); peers.delete(id); }

  me.onChange((s, { userId, self, removed }) => {
    if (self) return;
    if (removed) remove(userId);
    else { const p = peers.get(userId) || spawn(userId); p.tgt.set(s.x, s.y - (s.sit ? SIT_EYE : EYE), s.z); p.yaw = s.yaw; p.sit = s.sit; }
    onCount(peers.size + 1);
  });
  wave.onMessage((_, { userId }) => { const p = peers.get(userId); if (p && !p.sit) play(p, 'Wave', 0.2); });

  let acc = 0;
  return {
    wave: () => wave.send(1),
    update(dt) {
      if ((acc += dt) >= 1 / SEND_HZ) {
        acc = 0;
        const c = camera.position, r = v => Math.round(v * 100) / 100;
        me.set({ x: r(c.x), y: r(c.y), z: r(c.z), yaw: r(camera.rotation.y), sit: ctx.player.seated ? 1 : 0 });
      }
      const k = 1 - Math.exp(-dt * 10);
      for (const p of peers.values()) {
        const o = p.root;
        if (p.first) { o.position.copy(p.tgt); o.rotation.y = p.yaw + Math.PI; p.first = false; }
        p.prev.copy(o.position);
        o.position.lerp(p.tgt, k);
        // 로봇은 +Z를 보고 있고 카메라 정면은 -Z라 반 바퀴 더 돌린다(최단 경로로 보간)
        const dy = Math.atan2(Math.sin(p.yaw + Math.PI - o.rotation.y), Math.cos(p.yaw + Math.PI - o.rotation.y));
        o.rotation.y += dy * k;
        const v = Math.hypot(o.position.x - p.prev.x, o.position.z - p.prev.z) / Math.max(dt, 1e-4);
        p.spd += (v - p.spd) * k;
        if (p.cur !== 'Wave' || p.sit) play(p, p.sit ? 'Sitting' : p.spd > 1.2 ? 'Running' : p.spd > 0.25 ? 'Walking' : 'Idle');
        p.acts.Walking.timeScale = Math.max(0.6, p.spd / 1.2); // 걸음 속도에 다리 박자 맞추기
        p.mixer.update(dt);
      }
    },
  };
}
