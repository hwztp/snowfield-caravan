// 눈 위 발자국: 풀(최대 160개) 재사용, 50초부터 눈 색으로 옅어지고 60초에 사라짐.
import * as THREE from 'three';

const N = 160, LIFE = 60;

export function createFootprints(scene) {
  const g = new THREE.CircleGeometry(0.07, 7); g.scale(1, 1.6, 1); g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new THREE.InstancedMesh(g, m, N); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.receiveShadow = true; scene.add(mesh);
  const born = new Float32Array(N).fill(-1), dm = new THREE.Object3D(), cA = new THREE.Color(0xb9c4d1), cB = new THREE.Color(0xeef2f6), tmp = new THREE.Color();
  dm.scale.setScalar(0); dm.updateMatrix();
  for (let i = 0; i < N; i++) { mesh.setMatrixAt(i, dm.matrix); mesh.setColorAt(i, cB); }
  let next = 0;
  return {
    add(x, y, z, yaw, side, now) {
      dm.position.set(x + Math.cos(yaw) * 0.1 * side, y + 0.015, z - Math.sin(yaw) * 0.1 * side);
      dm.rotation.set(0, yaw, 0); dm.scale.setScalar(1); dm.updateMatrix();
      mesh.setMatrixAt(next, dm.matrix); mesh.setColorAt(next, cA); born[next] = now;
      next = (next + 1) % N; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    },
    update(now) {
      for (let i = 0; i < N; i++) {
        if (born[i] < 0) continue;
        const age = now - born[i];
        if (age > LIFE) { dm.scale.setScalar(0); dm.updateMatrix(); mesh.setMatrixAt(i, dm.matrix); born[i] = -1; mesh.instanceMatrix.needsUpdate = true; }
        else if (age > LIFE - 10) { mesh.setColorAt(i, tmp.lerpColors(cA, cB, (age - LIFE + 10) / 10)); mesh.instanceColor.needsUpdate = true; }
      }
    },
  };
}
