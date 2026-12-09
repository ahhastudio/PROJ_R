import * as THREE from 'three';
import { FX, type FxId, type PixelFxLayer } from '../view/pixelFx';
import { CELL } from '../view/scene';

/** `?demo=fx`: every effect in a row beside the player, replayed in a loop. */
export function fxDemo(fx: PixelFxLayer, origin: THREE.Vector3): (dt: number) => void {
  const ids = (Object.keys(FX) as FxId[]).filter((id) => id !== 'torch');
  let t = 99;
  return (dt) => {
    t += dt;
    if (t < 3.5) return;
    t = 0;
    ids.forEach((id, i) => {
      const p = origin.clone().add(new THREE.Vector3(((i % 5) - 2) * CELL * 1.5, 0, (Math.floor(i / 5) - 1) * CELL * 1.5));
      fx.play(id, p, { angle: id === 'lance' ? -0.4 : 0 });
    });
  };
}
