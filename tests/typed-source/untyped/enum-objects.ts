// Enums as values (the .out file is the output of the same code with the enums emitted as tsc emits them).
enum Kind { Text, Method = 5, Field, Alias = 5 }
enum Word { Yes = "y", No = "n" }
const enum Side { Left = 1, Right }
namespace Schemes { export const file = "file"; export const http = "http"; export namespace Deep { export const x = "x"; } }
const api = { Kind, Word: Word, make: (k: Kind) => Kind[k] };
console.log(api.Kind === Kind, api.Kind.Field, api.Word.No, Object.keys(api.Kind).join(), Object.keys(Word).join(), JSON.stringify(api));
const loose: any = Kind;
console.log(loose.Method, loose[5], loose["6"], api.make(0), loose[99], Object.values(Word).includes("y" as Word));
for (const name in Kind) if (isNaN(Number(name))) console.log(name, Kind[name as keyof typeof Kind], Side.Right);
class Place { constructor(scheme: string) { this.scheme = scheme; } scheme: string; }
const local = (p: Place): boolean => p.scheme === Schemes.file || p.scheme === Schemes.Deep.x;
console.log(local(new Place("file")), local(new Place("x")), local(new Place("http")));
