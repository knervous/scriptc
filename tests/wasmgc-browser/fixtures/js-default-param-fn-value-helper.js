var defineProperty = Object.defineProperty;
var exportAll = (all) => {
  let target = {};
  for (var name in all) defineProperty(target, name, { get: all[name], enumerable: true });
  return target;
};
/**
 * @param {String} [marker] - a marker attribute
 * @param {String} [attr] - the controlled attribute
 * @return {string} what was applied
 */
var applyTo = function (target, parent, marker, attr) {
  return `${target}:${parent}:${marker}:${attr}`;
};
/**
 * @param [parent] - defaults to the body
 * @param {String} [marker] - a marker attribute
 * @return {string} what was applied
 */
var hideOthers = function (target, parent, marker) {
  if (marker === void 0) marker = "data-hidden";
  return applyTo(target, parent || "body", marker, "aria-hidden");
};
var fragmentExports = exportAll({ fragment: () => fragment, rebuild: () => rebuild, ext: () => ext });
var ext = { name: "ibl" };
/**
 * @param hasNormal - whether there is a normal map
 * @param bent - bent-normal code
 * @param sky - skybox code
 * @param occlusion - the occlusion expression
 */
function fragment(hasNormal, bent = ``, sky = ``, occlusion = `occlusion`) {
  return { id: `${hasNormal}|${bent}|${sky}|${occlusion}`, bindings: hasNormal ? [{ name: "a", type: { kind: "t" } }, { name: "b", visibility: 2 }] : [] };
}
/**
 * @param scene - the scene
 */
async function rebuild(scene, force = false) {
  return `rebuild ${scene}:${force}`;
}
export async function run(out) {
  out(hideOthers("dlg"));
  out(hideOthers("dlg", "root", "m"));
  const ns = await Promise.resolve().then(() => fragmentExports);
  out(`${ns.ext.name} ${Object.keys(ns).join(",")}`);
  out(fragment(true).id);
  out(`${fragment(false, "b", "s").id} ${fragment(true).bindings.length}`);
  out(await rebuild("sc"));
  out(await rebuild("sc", true));
}
