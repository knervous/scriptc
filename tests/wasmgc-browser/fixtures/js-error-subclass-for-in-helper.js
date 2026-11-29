// An Error subclass whose constructor adds two own fields, walked with for-in through an untyped parameter.
export class Fault extends Error { constructor(message) { super(message); this.code = 3; this.hint = "retry"; } }
const keysIn = (o) => { const keys = []; for (const k in o) keys.push(k); return keys.join(","); };
export function walk() {
  const values = [new Fault("bad"), { plain: 1 }];
  return "fault:[" + keysIn(values[0]) + "] plain:[" + keysIn(values[1]) + "] keys:[" + Object.keys(values[0]).join(",") + "]";
}
