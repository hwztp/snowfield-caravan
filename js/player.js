// 1인칭 이동/시점: PC 포인터락 + WASD, 모바일 가상 조이스틱 + 드래그 시점. 점프 없음, 부드러운 가속.
import * as THREE from 'three';

const R = 0.22, EYE = 1.55, SPEED = 1.5, SLOW = 0.7, ACC = 5;

// 원(플레이어) vs XZ 축정렬 상자 밀어내기
export function pushOut(p, b) {
  const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
  const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
  if (d2 >= R * R) return;
  if (d2 > 1e-10) { const d = Math.sqrt(d2), k = (R - d) / d; p.x += dx * k; p.z += dz * k; return; }
  const o = [[p.x - b.x0 + R, -1, 0], [b.x1 - p.x + R, 1, 0], [p.z - b.z0 + R, 0, -1], [b.z1 - p.z + R, 0, 1]].sort((a, c) => a[0] - c[0])[0];
  p.x += o[1] * o[0]; p.z += o[2] * o[0];
}
{ const t = { x: 0.1, z: 0 }; pushOut(t, { x0: 0.2, x1: 1, z0: -1, z1: 1 }); console.assert(Math.abs(t.x - (0.2 - R)) < 1e-6, 'pushOut self-check failed'); }

export function createPlayer(ctx) {
  const { camera, world, state } = ctx;
  camera.rotation.order = 'YXZ';
  const pos = new THREE.Vector3(6, 0, 7.5); pos.y = world.groundAt(pos.x, pos.z);
  let yaw = Math.atan2(6, 7.5), pitch = -0.08, walked = 0, side = 1, bobT = 0, seat = null;
  const vel = new THREE.Vector2(), keys = {}, tgt = new THREE.Vector3(), touchMove = { x: 0, y: 0 };
  camera.position.set(pos.x, pos.y + EYE, pos.z);

  const P = { pos, bob: true, onStep: null, onTap: null, fov: null, get seated() { return !!seat; }, get seatEye() { return seat?.eye; } };
  addEventListener('keydown', e => { keys[e.code] = true; });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  // 확대 중엔 시점 회전도 느리게
  const look = (dx, dy, s = 0.0022 * camera.fov / 70) => { yaw -= dx * s; pitch = Math.max(-1.45, Math.min(1.45, pitch - dy * s)); };
  document.addEventListener('mousemove', e => { if (document.pointerLockElement && state.mode === 'play') look(e.movementX, e.movementY); });

  // 앉기/눕기: 시점이 eye 위치로 부드럽게 이동, 이동키/Space/E(빈 곳)로 일어남
  P.sit = (eye, y, p) => { if (!seat) seat = { from: pos.clone() }; seat.eye = eye.clone(); yaw = y; pitch = p; vel.set(0, 0); };
  P.stand = () => { if (seat) { pos.copy(seat.from); seat = null; } P.fov = null; };
  // 화면 집중: 앉은 자리에서 대상(w x h, 정면 기준)을 바라보며 화면을 꽉 채우도록 시야각을 좁힌다
  P.focusOn = (pt, w, h) => {
    if (!seat) return;
    const d = pt.clone().sub(seat.eye), dist = d.length(), m = 0.53; // 테두리가 살짝 보이게 여유
    yaw = Math.atan2(-d.x, -d.z); pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    P.fov = THREE.MathUtils.radToDeg(Math.max(2 * Math.atan(h * m / dist), 2 * Math.atan(w * m / dist / camera.aspect)));
  };

  P.update = dt => {
    let ix = 0, iz = 0;
    if (state.mode === 'play') {
      if (keys.KeyW || keys.ArrowUp) iz -= 1;
      if (keys.KeyS || keys.ArrowDown) iz += 1;
      if (keys.KeyA || keys.ArrowLeft) ix -= 1;
      if (keys.KeyD || keys.ArrowRight) ix += 1;
      ix += touchMove.x; iz += touchMove.y;
      if (seat && (Math.abs(ix) + Math.abs(iz) > 0.3 || keys.Space)) P.stand();
    }
    const fv = P.fov ?? 70;
    if (Math.abs(camera.fov - fv) > 0.01) { camera.fov += (fv - camera.fov) * (1 - Math.exp(-dt * 5)); camera.updateProjectionMatrix(); }
    if (seat) { camera.position.lerp(seat.eye, 1 - Math.exp(-dt * 4)); camera.rotation.set(pitch, yaw, 0); return; }

    const len = Math.hypot(ix, iz); if (len > 1) { ix /= len; iz /= len; }
    const sp = keys.ShiftLeft || keys.ShiftRight ? SLOW : SPEED, s = Math.sin(yaw), c = Math.cos(yaw);
    const a = 1 - Math.exp(-dt * ACC);
    vel.x += ((ix * c + iz * s) * sp - vel.x) * a; vel.y += ((-ix * s + iz * c) * sp - vel.y) * a;
    const px = pos.x, pz = pos.z;
    pos.x += vel.x * dt; pos.z += vel.y * dt;
    for (let i = 0; i < 2; i++) for (const b of world.colliders) if (b.on !== false) pushOut(pos, b);
    world.constrain(pos, px, pz);
    pos.y += (world.groundAt(pos.x, pos.z) - pos.y) * (1 - Math.exp(-dt * 10));

    const spd = vel.length(), d = spd * dt;
    walked += d; bobT += d * 8;
    if (walked > 0.7) { walked = 0; side = -side; P.onStep?.(pos, yaw, side); }
    const bob = P.bob ? Math.sin(bobT) * 0.025 * Math.min(spd / SPEED, 1) : 0;
    camera.position.lerp(tgt.set(pos.x, pos.y + EYE + bob, pos.z), 1 - Math.exp(-dt * 12));
    camera.rotation.set(pitch, yaw, 0);
  };

  P.initTouch = () => {
    const joy = document.getElementById('joy'), knob = document.getElementById('knob');
    let joyId = null, lookId = null, lx = 0, ly = 0, tap = null;
    addEventListener('touchstart', e => {
      if (state.mode !== 'play' || e.target.closest?.('button')) return;
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.4 && joyId === null) joyId = t.identifier;
        else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; tap = performance.now(); }
      }
    }, { passive: true });
    addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) {
          const r = joy.getBoundingClientRect();
          let dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
          const l = Math.hypot(dx, dy); if (l > 50) { dx *= 50 / l; dy *= 50 / l; }
          knob.style.transform = `translate(${dx}px,${dy}px)`; touchMove.x = dx / 50; touchMove.y = dy / 50;
        } else if (t.identifier === lookId) {
          if (Math.hypot(t.clientX - lx, t.clientY - ly) > 6) tap = null;
          look(t.clientX - lx, t.clientY - ly, 0.005); lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: true });
    const end = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) { joyId = null; touchMove.x = touchMove.y = 0; knob.style.transform = ''; }
        if (t.identifier === lookId) { lookId = null; if (tap && performance.now() - tap < 250) P.onTap?.(); }
      }
    };
    addEventListener('touchend', end); addEventListener('touchcancel', end);
  };
  return P;
}
