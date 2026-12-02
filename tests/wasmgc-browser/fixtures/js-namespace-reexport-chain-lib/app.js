import * as eager from "./shim.ts";
export function run(log) {
  const { createHosts: direct } = eager;
  log(typeof direct + " " + direct("a").output);
  return Promise.resolve(eager).then(({ createHosts, markup }) => {
    log(createHosts("b").output + " " + markup());
    return Promise.all([Promise.resolve(eager)]);
  }).then(([{ createHosts, mountApp }]) => {
    log(createHosts("c").output + " " + mountApp("demo"));
    log(Object.keys(eager).join(","));
  });
}
