// reverse on an array the caller typed: reversed in place, and the same array comes back.
export function flip(list) {
  const back = list.reverse();
  return `${back === list} ${list.length}`;
}
