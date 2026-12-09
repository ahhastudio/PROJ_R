import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** World units per grid cell. */
export const CELL = 2;
export const cellToWorld = (x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 => out.set(x * CELL, 0, y * CELL);

const Vignette = {
  uniforms: { tDiffuse: { value: null }, strength: { value: 0.85 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float strength; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.2, length(d) * 1.25);
      gl_FragColor = vec4(c.rgb * mix(1.0 - strength, 1.0, v), c.a); }`,
};

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  render(): void;
  /** follow a world point; `zoom` scales the camera distance */
  follow(target: THREE.Vector3, dt: number): void;
  zoom(delta: number): void;
}

/** Renderer, camera and the dark post chain (bloom, vignette). `pixel` > 1 renders at 1/pixel resolution, upscaled sharp. */
export function makeStage(host: HTMLElement, pixel: number): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: pixel <= 1 });
  renderer.setPixelRatio(pixel > 1 ? 1 / pixel : Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  if (pixel > 1) renderer.domElement.style.imageRendering = 'pixelated';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#030306');
  scene.fog = new THREE.Fog('#030306', 26, 48);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 200);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.86);
  composer.addPass(bloom);
  composer.addPass(new ShaderPass(Vignette));
  composer.addPass(new OutputPass());

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  let dist = 22;
  const look = new THREE.Vector3();
  const pitch = THREE.MathUtils.degToRad(56);
  return {
    renderer, scene, camera,
    render: () => composer.render(),
    follow(target, dt) {
      look.lerp(target, 1 - Math.exp(-dt * 6));
      camera.position.set(look.x, look.y + Math.sin(pitch) * dist, look.z + Math.cos(pitch) * dist);
      camera.lookAt(look);
    },
    zoom(delta) { dist = THREE.MathUtils.clamp(dist * (delta > 0 ? 1.1 : 0.9), 10, 40); },
  };
}
