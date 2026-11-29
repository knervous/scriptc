// The `tune:io` host module (io.d.ts): the parameters the runner put in the page's query string as JSON (`p=`).
export function createModules() {
  const p = JSON.parse(new URLSearchParams(location.search).get("p") ?? "{}");
  return {
    "tune:io": {
      param: (name) => Number(p[name] ?? NaN),
      count: (name) => (Array.isArray(p[name]) ? p[name].length : 0),
      item: (name, index) => Number(p[name][index]),
    },
  };
}
