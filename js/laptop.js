// 노트북: 3D 화면에는 실제 YouTube 플레이어(iframe)를 CSS3DRenderer로 정렬해 "출력"만, 조작은 2D 패널.
// 알려진 한계: (1) WebGL 텍스처로는 교차출처 iframe을 그릴 수 없어 CSS 레이어 + 투명 "구멍" 메시로 합성한다.
//   (2) 반투명 물체(눈송이, 김)가 화면 앞을 지날 때 가림 처리가 완벽하지 않다. (3) 모바일에선 성능이 떨어질 수 있다.
//   (4) 유튜브 검색은 API 키가 필요해 구현하지 않았다(링크/재생목록 붙여넣기만). (5) file://로 열면 재생 불가, http 서버 필요.
import * as THREE from 'three';
import { CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';

export function parseYouTube(s) {
  s = (s || '').trim();
  const list = s.match(/[?&]list=([\w-]+)/);
  const id = s.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/) || s.match(/^([\w-]{11})$/);
  if (id) return { id: id[1] };
  if (list) return { list: list[1] };
  return null;
}
console.assert(parseYouTube('https://youtu.be/dQw4w9WgXcQ?si=x')?.id === 'dQw4w9WgXcQ'
  && parseYouTube('https://www.youtube.com/playlist?list=PL12-ab_C')?.list === 'PL12-ab_C'
  && parseYouTube('안녕') === null, 'parseYouTube self-check failed');

export function createLaptop(ctx) {
  const { lid, center, w, h, seat } = ctx.caravan.laptop;
  const $ = id => document.getElementById(id);
  // 화면 하나 = CSS3D로 정렬한 div(iframe 자리) + WebGL 캔버스의 알파 0 "구멍"(깊이는 정상 기록 -> 앞 물체가 가림)
  function screen(parent, c, sw, sh, rotY, hostId, text, PX) {
    const PY = Math.round(PX * sh / sw), el = document.createElement('div');
    el.style.cssText = `width:${PX}px;height:${PY}px;background:#1f2328;color:#9aa6b2;font:${Math.round(PX / 26)}px sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden;pointer-events:none`;
    el.innerHTML = `<div id="${hostId}">${text}</div>`;
    const obj = new CSS3DObject(el); obj.position.copy(c); obj.rotation.y = rotY; obj.scale.setScalar(sw / PX); parent.add(obj);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh),
      new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending, fog: false, toneMapped: false }));
    hole.position.copy(c); hole.rotation.y = rotY; parent.add(hole);
    return { PX, PY };
  }
  const { PX, PY } = screen(lid, center, w, h, Math.PI / 2, 'ytHost', '링크를 붙여넣으면<br>여기에서 재생돼요', 640);
  const tvd = ctx.caravan.tv, TV = screen(tvd.group, tvd.center, tvd.w, tvd.h, 0, 'tvHost', '노트북에서 재생하면<br>여기에도 나와요', 960);

  const msg = t => ($('ytMsg').textContent = t), vol = $('ytVol');
  let player = null, ready = false, pending = null, apiLoading = false, tv = null, tvReady = false;
  function play(r) { pending = null; msg(''); r.id ? player.loadVideoById(r.id) : player.loadPlaylist({ listType: 'playlist', list: r.list }); }
  function loadAPI() {
    if (apiLoading) return; apiLoading = true;
    window.onYouTubeIframeAPIReady = () => {
      player = new YT.Player('ytHost', {
        width: PX, height: PY, playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => { ready = true; player.getIframe().style.pointerEvents = 'none'; player.setVolume(+vol.value); if (pending) play(pending); },
          onStateChange: e => ctx.audio.duck(e.data === 1),
          onError: e => msg(`재생할 수 없는 영상이에요 (오류 ${e.data}). 퍼가기가 막힌 영상일 수 있어요.`),
        },
      });
      // TV: 소리 없는 두 번째 플레이어가 노트북 플레이어를 따라감(교차출처 iframe은 복제할 수 없어서)
      tv = new YT.Player('tvHost', {
        width: TV.PX, height: TV.PY, playerVars: { playsinline: 1, rel: 0, controls: 0, mute: 1, disablekb: 1 },
        events: { onReady: () => { tvReady = true; tv.mute(); tv.getIframe().style.pointerEvents = 'none'; } },
      });
    };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiLoading = false; msg('유튜브에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.'); };
    document.head.appendChild(s);
  }
  $('ytLoad').onclick = () => {
    const r = parseYouTube($('ytUrl').value);
    if (!r) return msg('유튜브 링크를 확인해 주세요.');
    if (ready) play(r); else { pending = r; msg('플레이어 준비 중…'); loadAPI(); }
  };
  $('ytToggle').onclick = () => { if (ready) player.getPlayerState() === 1 ? player.pauseVideo() : player.playVideo(); };
  vol.oninput = () => ready && player.setVolume(+vol.value);

  // 1초마다 TV를 노트북에 맞춤: 같은 영상, 같은 재생/정지 상태, 0.6초 넘게 어긋나면 위치 맞춤
  setInterval(() => {
    if (!ready || !tvReady || !player.getVideoData) return;
    const id = player.getVideoData()?.video_id, st = player.getPlayerState(), at = player.getCurrentTime();
    if (!id) return;
    if (tv.getVideoData()?.video_id !== id) { tv.loadVideoById(id, at); tv.mute(); return; }
    if (st === 1) { if (tv.getPlayerState() !== 1) tv.playVideo(); if (Math.abs(tv.getCurrentTime() - at) > 0.6) tv.seekTo(at + 0.15, true); }
    else if (tv.getPlayerState() === 1) { tv.pauseVideo(); tv.seekTo(at, true); }
  }, 1000);

  const api = {
    open() {
      ctx.player.sit(seat.eye, seat.yaw, seat.pitch);
      ctx.ui.openPanel('laptop', 'laptopPanel');
      if (location.protocol === 'file:') msg('유튜브는 로컬 서버(http)로 열어야 재생돼요. README를 참고하세요.');
    },
    close() { ctx.ui.closePanel('laptopPanel'); },
  };
  $('laptopClose').onclick = api.close;
  return api;
}
