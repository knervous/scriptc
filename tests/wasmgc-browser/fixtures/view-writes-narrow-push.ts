// @native-any-only: the production recipe's lane
const wide = [{ x: 1, y: 2 }];
const narrow: { x: number }[] = wide;
narrow.push({ x: 0 });
console.log("length", wide.length);
export {};
