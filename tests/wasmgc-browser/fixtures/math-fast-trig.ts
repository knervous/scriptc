// fastMath (the WasmGC default): Math.sin and Math.cos are within 2 ulp of fdlibm's (the table: exact fdlibm results, as
// bits). Node's own Math is within 1 ulp of them on every host, so every line prints the same under Node and compiled.
// Special values whose result is exact on every host print their bits.
const TABLE: [number, string, string][] = [
  [-0.315790071617812, "bfd3e056cee60085", "3fee6aea9203249e"],
  [-0.338464476400986, "bfd54020d4bc24a9", "3fee2f3b67ae02d2"],
  [0.147913810238242, "3fc2dd2f7a9250d2", "3fefa68c87fa1ad6"],
  [-0.234518028004095, "bfcdbe705b51c069", "3fef1fc18269859f"],
  [-0.19006835417822, "bfc82eba4faf50e9", "3fef6c7911705b2c"],
  [0.203256660280749, "3fc9d68c8a8590e0", "3fef575cd52a6b0c"],
  [-0.677051023952663, "bfe40c43f5e93eca", "3fe8f109d360876a"],
  [-0.22514964430593, "bfcc938775a4dd34", "3fef313d5f1f4212"],
  [0.518806834612042, "3fdfbbe9de18b2a0", "3febca06c01d017a"],
  [-0.323122229287401, "bfd452641e9c1dd9", "3fee580d8a52c29b"],
  [0.301790551096201, "3fd305d248154ba7", "3fee8dc4ec1cd00e"],
  [0.0475585658568889, "3fa8573f29f2e806", "3feff6bcc280a09e"],
  [-1.06145100016147, "bfebf023bd7b2d24", "3fdf34eedf50111a"],
  [-2.30963593209162, "bfe7a7f0aaef2cc0", "bfe58cbe35b4ef8a"],
  [0.666543027386069, "3fe3c8e3afb412ea", "3fe9269d5d8def4a"],
  [0.949067634064704, "3fea030dd6bf0ae7", "3fe2a35bce5387be"],
  [2.21999938879162, "3fe97d77a5ecbfc5", "bfe3587cfbbabfa5"],
  [1.89903620956466, "3fee4aa3a32dd113", "bfd4a1d4be09736d"],
  [2.66313344612718, "3fdd7763b1f90714", "bfec68151a8b8105"],
  [-0.38417732482776, "bfd7fcaab1548b5e", "3fedaadc78bca700"],
  [2.65479890909046, "3fddf0584c4f687a", "bfec486517f10c7d"],
  [-1.42943836608902, "bfefae4a24f9be09", "3fc2089b5a03dc69"],
  [1.52009351737797, "3feff578ecb29778", "3fa9f2df1e9b9a59"],
  [-0.921578593086451, "bfe97d650befa183", "3fe358957e18b5ec"],
  [5.39167074486613, "bfe8e592e1677748", "3fe41a7efd5d7b5e"],
  [-19.8106827866286, "bfea3c1b7dd05d69", "3fe252b5e72d7dfb"],
  [-7.32269406318665, "bfeb96c70454807a", "3fe0366d2836fd61"],
  [2.10719316266477, "3feb817accd81f86", "bfe05a7529b10089"],
  [5.14180349186063, "bfed183edf1660ea", "3fdaa54a697b453b"],
  [-10.0999917741865, "3fe40086b22dd361", "bfe8fa74e7303cdd"],
  [0.634791143238544, "3fe2f9eec22f2152", "3fe9c4297ef4d2ed"],
  [-4.82958194799721, "3fefc7cf219b0d64", "3fbdeeca30e78bfd"],
  [9.55072885379195, "bfc014416c8e4662", "bfefbf1bc25feab0"],
  [-3.61192303709686, "3fdd00ea2064406c", "bfec868053f06852"],
  [-6.75060473382473, "bfdcd65e5e4a5df5", "3fec9146f1ee2f9c"],
  [19.0981493052095, "3fcf7e440c8b7258", "3fef042c6d372e3e"],
  [-71.700544282794, "bfe0e4488899c4ec", "bfeb2db069020533"],
  [40.3820605948567, "3fdc55baf6c4a6f9", "bfecb1631f61ada6"],
  [338.266032189131, "bfeb5df57ac6109c", "3fe095a22d22c5d7"],
  [-343.916008807719, "3fefe005a0336502", "bfb698f9c15b6abb"],
  [194.29371021688, "bfddd6dae1584202", "3fec4f204bf96ea4"],
  [-273.146869800985, "bfc5de5f8834bd51", "bfef878e1e9d07a4"],
  [395.39889395237, "bfdb5cf908f6a905", "3feced8064da0240"],
  [332.810446433723, "bfc939cbeada8c8a", "3fef5f56f90ae0e0"],
  [297.204471006989, "3fee55db774af8bc", "bfd45f7c83f1b8f2"],
  [-339.042712561786, "3fcf948447bd29cb", "3fef02c268266159"],
  [-82.2725288569927, "bfe1d554626017a2", "3fea91f52fef33ac"],
  [307.758692465723, "bfbdfb74e9d39c06", "3fefc79f5e9c8e87"],
  [5094.69491522759, "bfea5de6b79848e0", "3fe221f32148eba2"],
  [1302.99271875992, "3fe63c5601e8cbda", "bfe70331d93f7055"],
  [-5795.58262601495, "bfe3838ea2fb264c", "bfe95c8e1f066186"],
  [-3921.34401993826, "bfe304761668d25b", "3fe9bc651f30b694"],
  [7094.4357784465, "3fe517027f5d3d15", "3fe8112200a6592e"],
  [5963.34216417745, "3fe20cde79db8402", "3fea6c59a4e1bec7"],
  [365.050977095962, "3fe2c147a3df42a8", "3fe9ed834550f49d"],
  [-3273.12583336607, "3fd9ba8ac96b20d6", "3fed4ce1c5ecd145"],
  [8471.43985982984, "3fefb52a96120071", "bfc14300dae924ac"],
  [-2318.09321930632, "3fd90ccbeef0b6bb", "3fed726d2e3aaea6"],
  [-3866.64234101772, "bfe39318d490af3d", "bfe950919791be2a"],
  [-2593.45901431516, "3fefe969500a6b84", "3fb2ff7574afb3f8"],
  [-56850.8825264871, "bfe2a447c8c55720", "3fea0264bb0199f0"],
  [-68023.8063912839, "bfec824e1a2f85c9", "bfdd1166499f3e46"],
  [-79119.8572143912, "bfed41e98d035015", "bfd9ec4993280888"],
  [66883.8100042194, "bfe48e5202fbee40", "3fe88648ac361264"],
  [21060.8678869903, "bfd719715c3a04b0", "3fedd7cec8fc8917"],
  [-11666.8128874153, "3febf33dc089cf38", "3fdf29d0e66a73ce"],
  [-54507.8303664923, "bfedcccb7e366436", "3fd7520aee4da49f"],
  [872.809020802379, "bfe0d3ebfeba6846", "3feb37d4d14db0ec"],
  [59648.9456482232, "3fdd3769f03d1cc2", "bfec78957ec0a559"],
  [8468.70322711766, "bfeb71621f1b8635", "3fe07569ddd49c03"],
  [15452.7125880122, "3fe68b0302ee1a26", "bfe6b6253bb7785a"],
  [73634.155606851, "3fefef54b483cefa", "3fb052a497285b76"],
  [-958798.588812351, "3fcbcbc4b5425f9a", "bfef3c83783fce49"],
  [-1065625.36582351, "3fd1a5144226039d", "bfeec281d5482edd"],
  [693370.139598846, "3fef397aa15503f5", "bfcc021ccd8c821d"],
  [1487033.28296542, "bfee46c43e1fb080", "bfd4b884f7c8fa3a"],
  [-1569254.4683814, "3fe3b5c91f40cd95", "bfe93598c64c4827"],
  [1461434.95514989, "bfe25666bd9e170e", "bfea39873477f1b7"],
  [574138.382077217, "bfcea44ff6737bda", "3fef11ce72372823"],
  [1245844.59289908, "3fec7c79053ec7af", "bfdd283c7576ca0a"],
  [-573587.138950825, "bfefb5130ce52542", "3fc145b45be9822e"],
  [-577044.608443975, "3f8765fe73efd29e", "bfefff771fc45d92"],
  [1178547.3048687, "bfe738c6809d92c8", "bfe6045b25a226a0"],
  [608054.082840681, "bfed87804edbbf49", "3fd8a8c84e7bb8e3"],
];
const scratch = new Float64Array(2);
const halves = new Uint32Array(scratch.buffer);
const fromHex = (h: string): number => {
  halves[1] = parseInt(h.slice(0, 8), 16);
  halves[0] = parseInt(h.slice(8), 16);
  return scratch[0]!;
};
const hex = (v: number): string => {
  scratch[0] = v;
  return (halves[1]! >>> 0).toString(16).padStart(8, "0") + (halves[0]! >>> 0).toString(16).padStart(8, "0");
};
/** The distance in ulps between two finite doubles of the same sign (the table holds no zeros). */
const ulps = (a: number, b: number): number => {
  scratch[0] = a;
  scratch[1] = b;
  return Math.abs((halves[1]! - halves[3]!) * 4294967296 + (halves[0]! - halves[2]!));
};
let within = 0, total = 0;
for (const [x, s, c] of TABLE) {
  for (const [got, want] of [[Math.sin(x), fromHex(s)], [Math.cos(x), fromHex(c)]] as const) {
    total++;
    if (Math.sign(got) === Math.sign(want) && ulps(got, want) <= 2) within++;
  }
}
console.log(`within 2 ulp: ${within}/${total}`);
const specials = [0, -0, 1e-300, -1e-300, 5e-324, 1e-9, Infinity, -Infinity, NaN];
console.log(specials.map((x) => `${hex(Math.sin(x))}/${hex(Math.cos(x))}`).join(" "));
// sin and cos of one argument together, and through a function value (both take the fast routines).
const f = [Math.sin, Math.cos];
let pairs = 0;
for (let i = 1; i < 50; i++) {
  const x = i * 0.731;
  const s = Math.sin(x), c = Math.cos(x);
  if (Math.abs(s * s + c * c - 1) < 4e-16 && f[0]!(x) === s && f[1]!(x) === c) pairs++;
}
console.log(`pairs ${pairs}/49`);
