// Promise.race of a Promise<void> against a Promise<unknown> in untyped JavaScript, as an admission waits for its
// settling or its cancellation (race-void-entry.ts).
async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
export async function admit(cancel) {
  const settling = sleep(5);
  const cancelled = new Promise((_resolve, reject) => {
    if (cancel) reject(new Error("cancelled"));
  });
  cancelled.catch(() => undefined);
  const first = await Promise.race([settling, cancelled]);
  return `settled ${String(first)}`;
}
export function valueRace() {
  const number = new Promise((resolve) => setTimeout(() => resolve(7), 1));
  const done = sleep(20);
  return Promise.race([done, number]);
}
