import fork from "forkstack";
export function run(): void {
  fork.push({ id: 1 }, 3);
  fork.push(null, 5);
  console.log(fork.count(), fork.provider());
  fork.pop();
  console.log(fork.count(), JSON.stringify(fork.provider()));
  fork.pop();
  console.log(fork.count(), fork.provider(), fork.peek());
  console.log(fork.request(), fork.request());
  fork.resetLane();
  const c = { flags: 1 };
  fork.setCursor(c);
  console.log(fork.request(), c.flags);
}
