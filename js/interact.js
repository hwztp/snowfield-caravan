// 시선 중앙 조준 상호작용 + 손에 드는 물건(집기 -> 놓기/사용)
import * as THREE from 'three';

export function createInteract(ctx) {
  const ray = new THREE.Raycaster(); ray.far = 2.4;
  const center = new THREE.Vector2(0, 0), list = [], occluders = [];
  const $ = id => document.getElementById(id);
  const promptEl = $('prompt'), holdEl = $('holding'), dropBtn = $('dropBtn');
  holdEl.style.pointerEvents = 'auto'; holdEl.onclick = () => I.inspect(); // 모바일: 손에 든 물건 이름을 탭해 자세히 보기
  let current = null, lastText = null, lastHold = null;
  // 손에 든 물건은 레이어 1(카메라만 봄, 레이캐스트 제외)
  const setLayer = (o, l) => o.traverse(c => { c.layers.set(l); if (l !== 1) c.layers.enable(2); }); // 2 = 실내/모닥불 점광원 그림자
  const logMat = new THREE.MeshStandardMaterial({ color: 0x8a6a55, roughness: 0.9 });

  const I = {
    hand: null, occluders, setLayer,
    // label(): 표시 문구(없으면 null = 지나침), act(): 실행
    add(obj, label, act) { obj.userData.it = { label, act }; list.push(obj); },
    take() { const h = I.hand; I.hand = null; return h; },
    pick(item) {
      if (item.spot) { item.spot.item = null; item.spot = null; }
      I.hand = item; ctx.camera.add(item.mesh);
      item.mesh.position.set(0.2, -0.2, -0.42);
      item.mesh.quaternion.copy(item.handQuat || new THREE.Quaternion());
      setLayer(item.mesh, 1); ctx.audio.sfx('pick');
    },
    place(item, spot) {
      if (item.spot) { item.spot.item = null; item.spot = null; }
      spot.parent.add(item.mesh); item.mesh.position.copy(spot.pos); item.mesh.quaternion.copy(spot.quat);
      setLayer(item.mesh, 0);
      if (spot.slot) { spot.item = item; item.spot = spot; }
    },
    inspect() { if (ctx.state.mode === 'play' && I.hand?.inspect) I.hand.inspect(); },
    drop() { ctx.shadowDirty?.(); const h = I.take(); if (h) h.onDrop ? h.onDrop(h) : I.place(h, h.home); },
    makeLog() {
      return { type: 'log', name: '장작', mesh: new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 6), logMat),
        handQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), onDrop: h => h.mesh.removeFromParent() };
    },
    update() {
      current = null; let text = '';
      if (ctx.state.mode === 'play') {
        ray.setFromCamera(center, ctx.camera);
        for (const hit of ray.intersectObjects(list.concat(occluders), true)) {
          let o = hit.object; while (o && !o.userData.it) o = o.parent;
          if (!o) break; // 벽 등 가림막
          const l = o.userData.it.label();
          if (l) { current = o.userData.it; text = l; break; }
        }
        if (!current && I.hand?.stickTo) { const s = I.hand.stickTo(ray); if (s) { current = s; text = s.label; } } // 사진 등 표면에 붙이기
        if (!current) text = I.hand?.useLabel?.() || (ctx.player.seated ? '일어나기' : '');
      }
      if (text !== lastText) {
        lastText = text; promptEl.textContent = (ctx.isTouch ? '' : 'E  ') + text; promptEl.classList.toggle('hidden', !text);
      }
      const dim = ctx.player.fov || I.hand?.mesh.position.x === 0 ? '0.25' : ''; // TV 집중·사진 자세히 보기 중엔 안내를 흐리게
      if (promptEl.style.opacity !== dim) { promptEl.style.opacity = dim; $('crosshair').style.opacity = dim; }
      const hold = ctx.state.mode === 'play' && I.hand ? I.hand.name + (I.hand.inspect ? (ctx.isTouch ? ' · 탭하여 자세히 보기' : ' · R 자세히 보기') : '') + (ctx.isTouch ? '' : ' · G 내려놓기') : '';
      if (hold !== lastHold) {
        lastHold = hold; holdEl.textContent = hold; holdEl.classList.toggle('hidden', !hold);
        dropBtn.classList.toggle('hidden', !(hold && ctx.isTouch));
      }
    },
    press() {
      if (ctx.state.mode !== 'play') return;
      ctx.shadowDirty?.(); // 상호작용 후 1.2초 동안 저장된 그림자를 다시 그림(문·물건 움직임 반영)
      if (current) return current.act();
      if (I.hand?.useLabel?.()) return I.hand.use();
      if (ctx.player.seated) ctx.player.stand();
    },
  };
  return I;
}
