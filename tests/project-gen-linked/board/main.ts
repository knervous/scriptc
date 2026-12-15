// The board piece of a two-piece page program (project-gen's linked mode, profile/linked.ts): it posts amounts to the
// ledger piece, lends it bytes to check, and is told back how many amounts the ledger holds. The page calls its frame
// export once per animation frame.
declare function ledger_add(amount: number): number;
declare function ledger_checksum(bytes: Uint8Array): number;

let seen = 0;
let frames = 0;

export function board_seen(count: number): void {
  seen = count;
}

export function board_frame(time: number): void {
  frames++;
  if (frames % 30 === 0) ledger_add(time > 0 ? 1 : 0);
}

// Untyped, as code on its way to typed has some: project-gen records what reaches it.
function describe(entry: any) {
  return entry.name + ":" + entry.size;
}

const sample = new Uint8Array([3, 1, 4, 1, 5, 9, 2, 6]);
console.log("board", ledger_add(2), ledger_checksum(sample), describe({ name: "sample", size: sample.length }), seen);

if (typeof document !== "undefined") {
  const button = document.createElement("button");
  button.textContent = "post";
  button.addEventListener("click", () => {
    ledger_add(5);
    button.textContent = describe({ name: "posted", size: seen });
  });
  document.body.appendChild(button);
}
