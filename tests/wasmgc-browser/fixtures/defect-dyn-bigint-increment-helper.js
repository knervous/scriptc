export function run(out) {
  const box = { count: [41n][0] };
  box.count++;
  let down = [3n][0];
  down--;
  out(`${box.count} ${down} ${typeof box.count}`);
}
