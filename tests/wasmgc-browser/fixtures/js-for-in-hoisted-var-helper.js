// @ts-nocheck
var hasOwnProperty = Object.prototype.hasOwnProperty;
// React's cloneElement: the for-in key is a `var` declared further down with a number, so one binding holds the
// loop's string keys and later a count.
function cloneProps(element, config, children) {
  var props = Object.assign({}, element.props), key = element.key;
  if (null != config) for (propName in void 0 !== config.key && (key = "" + config.key), config)
    !hasOwnProperty.call(config, propName) || "key" === propName || (props[propName] = config[propName]);
  var propName = arguments.length - 2;
  if (1 === propName) props.children = children;
  else if (1 < propName) props.children = Array.from(arguments).slice(2);
  return { key, props };
}
export function run(out) {
  const a = cloneProps({ key: null, props: { x: 1 } }, { key: 7, y: "two", z: true }, "kid");
  out(`${a.key} ${JSON.stringify(a.props)}`);
  const b = cloneProps({ key: "k", props: {} }, null, "a", "b");
  out(`${b.key} ${JSON.stringify(b.props)}`);
  var last;
  for (last in { p: 1, q: 2 }) {}
  var count = 3;
  out(`${last} ${count}`);
}
