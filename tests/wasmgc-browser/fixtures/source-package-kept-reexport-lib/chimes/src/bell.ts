// Listed in the package's sideEffects: its top level prints.
console.log("bell hung");
let struck = 0;
export function strike(what: string): string {
  struck++;
  return `${what} struck ${struck}x`;
}
