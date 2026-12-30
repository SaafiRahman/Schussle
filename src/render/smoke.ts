// The Grim set's smoke, for its cloak (flameRig.ts) and its trail (trailFx.ts): one soft puff, drawn once. Render-only.
import * as THREE from 'three';

let tex: THREE.CanvasTexture | null = null;
/** A billowing puff, white, so an instance's colour paints it. */
export function puffTexture(): THREE.CanvasTexture {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  // Overlapping soft balls: solid in the middle, wispy at the edge.
  for (const [x, y, r] of [[64, 66, 40], [42, 56, 28], [86, 54, 27], [48, 84, 27], [82, 84, 28], [64, 40, 25]]) {
    const f = g.createRadialGradient(x, y, r * 0.25, x, y, r);
    f.addColorStop(0, 'rgba(255,255,255,.8)');
    f.addColorStop(0.65, 'rgba(255,255,255,.5)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  }
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
/** Puffs that always face the camera: an instance's place and size count, not how it's turned. */
export function puffs(max: number, opacity: number): THREE.InstancedMesh {
  const mat = new THREE.MeshBasicMaterial({ map: puffTexture(), transparent: true, depthWrite: false, opacity });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', /* glsl */ `
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);
  gl_Position = projectionMatrix * mvPosition;`);
  };
  mat.customProgramCacheKey = () => 'puffs';
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), mat, max);
  m.frustumCulled = false;
  m.renderOrder = 3;
  m.count = 0;
  m.setColorAt(0, new THREE.Color());
  return m;
}
