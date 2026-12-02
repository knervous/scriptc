// A flatMap that answers a one-pair array or an empty one, fed to Object.fromEntries (a UI renderer's instrument scene
// reads its studio lights this way). Describing that union's members crashes the typescript-go checker.
export function lights(spec) {
  const a = { raw: (k) => k in spec, number: (k) => spec[k] };
  const reach = Math.min(128, Math.max(spec.reach, Math.ceil(spec.o / Math.tan(spec.l) + 1.5 * spec.o + 1))), studio = Object.fromEntries([
    "key",
    "keyRadius",
    "fill",
    "floor",
  ].flatMap((e) => a.raw(`studio.${e}`) ? [[e, a.number(`studio.${e}`)]] : []));
  return `${reach} ${JSON.stringify(studio)}`;
}
