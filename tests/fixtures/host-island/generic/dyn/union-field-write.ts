// A field whose declared type is wider than one implementor's slot, written through the interface.
interface IP { exposure: number; toneMappingEnabled: boolean | number }
class Img { exposure = 2; toneMappingEnabled = false; other = 1; }
interface Scene { imageProcessing: IP }
const s1: Scene = { imageProcessing: { exposure: 1, toneMappingEnabled: false } };
const s2: Scene = { imageProcessing: new Img() };
function lin(scene: Scene, run: () => number): number {
  const ip = scene.imageProcessing; const was = ip.toneMappingEnabled; const lit = was === true;
  ip.toneMappingEnabled = -1;
  try { return run() + (lit ? 1 : 0); } finally { ip.toneMappingEnabled = was; }
}
console.log(lin(s1, () => (s1.imageProcessing.toneMappingEnabled === -1 ? 10 : 20)), s1.imageProcessing.toneMappingEnabled);
console.log(s2.imageProcessing.exposure);
