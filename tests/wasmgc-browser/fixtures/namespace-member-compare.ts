// @profile: Node does not run namespaces (type strip mode); the output is tsc's.
// @expect: true true false true
// @expect: true none
// @expect: true file
// A namespace's member compared with a field, and tested for absence.
namespace Schemas { export const file = "file"; export const http = "http"; export let last: string | undefined; export namespace Deep { export const port = 80; } }
const uri = { scheme: "file", port: 80 };
console.log(uri.scheme === Schemas.file, uri.scheme !== Schemas.http, Schemas.http === uri.scheme, uri.port === Schemas.Deep.port);
console.log(Schemas.last === undefined, Schemas.last ?? "none");
Schemas.last = uri.scheme;
console.log(Schemas.last === Schemas.file, Schemas.last ?? "none");
