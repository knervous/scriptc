// A constructor function whose hoisted helper assigns `let` bindings declared further down, without initializers.
export function Program(make) {
  function onFirstUse() {
    cachedUniforms = make();
    cachedAttributes = cachedUniforms * 2;
  }
  let cachedUniforms;
  let cachedAttributes;
  this.getUniforms = function () {
    if (cachedUniforms === undefined) onFirstUse();
    return cachedUniforms + cachedAttributes;
  };
}
export function run() {
  let made = 0;
  const p = new Program(() => ++made);
  return `${p.getUniforms()} ${p.getUniforms()} ${made}`;
}
