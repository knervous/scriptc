// The untyped half of page-json-import: a JSON module imported with no import attribute, as an app built by Vite or
// esbuild writes it.
import data from "./page-json-import-data.json";
export function describe() { return `${data.name} ${data.version} ${data.tags.join("")}`; }
