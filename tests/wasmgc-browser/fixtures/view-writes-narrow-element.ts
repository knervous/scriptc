// @native-any-only: the production recipe's lane
const wide = [{ x: 1, y: 2 }];
const narrow: { x: number }[] = wide;
narrow[0]!.x = 4;
console.log(wide[0]!.x, wide[0]!.y);
export {};
