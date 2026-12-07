// CC0 사진 질감(Poly Haven 1K) 로더 + 월드 스케일 UV 도우미
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map();
export const texConfig = { anisotropy: 8 };

export function loadTex(file, srgb = false) {
  if (!cache.has(file)) {
    const t = loader.load('assets/textures/' + file);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = texConfig.anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(file, t);
  }
  return cache.get(file);
}

// name_diff / name_nor_gl / name_rough 세트. 반복 밀도는 텍스처가 아니라 UV(worldUV)로 조절한다
// (Texture.clone은 이미지 업로드 버전이 공유되지 않아 로딩 전 복제 시 검게 나올 수 있음).
export function texSet(name) {
  return { map: loadTex(`${name}_diff_1k.jpg`, true), normalMap: loadTex(`${name}_nor_gl_1k.jpg`), roughnessMap: loadTex(`${name}_rough_1k.jpg`) };
}

// scale = 텍스처 한 장이 덮는 크기(m)
export function pbr(name, o = {}, scale = 1) {
  const s = texSet(name);
  const m = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, ...o });
  m.userData.uvScale = scale; return m;
}

// 법선의 주축 방향으로 평면 투영한 UV(미터 단위 / scale). 상자·벽에 질감이 늘어나지 않게 한다.
export function worldUV(geo, s = 1) {
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / s; uv[i * 2 + 1] = v / s;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// 캔버스로 그리는 보조 질감(침엽 가지, 마른 풀, 자작나무 껍질 등)
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = texConfig.anisotropy; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
