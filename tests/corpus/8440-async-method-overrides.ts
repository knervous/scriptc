// Async methods in override chains: async over plain, plain over async, async over abstract, three deep, through super.
abstract class Source {
  log: string[] = [];
  abstract read(n: number): Promise<string>;
  load(name: string): Promise<string> {
    this.log.push("base " + name);
    return Promise.resolve("base:" + name);
  }
  async later(n: number): Promise<number> {
    await null;
    return n + 1;
  }
}

class Slow extends Source {
  async read(n: number): Promise<string> {
    this.log.push("read " + n);
    await null;
    this.log.push("read on " + n);
    return "slow" + n;
  }
  override async load(name: string): Promise<string> {
    this.log.push("slow " + name);
    const text = await super.load(name + "!");
    return "slow(" + text + ")";
  }
  override later(n: number): Promise<number> {
    return Promise.resolve(n * 10);
  }
}

class Failing extends Slow {
  override async read(n: number): Promise<string> {
    if (n > 1) throw new Error("no " + n);
    return (await super.read(n)) + "?";
  }
  override async later(n: number): Promise<number> {
    const a = await super.later(n);
    return a + 0.5;
  }
}

class Plain extends Source {
  read(n: number): Promise<string> {
    return Promise.resolve("plain" + n);
  }
}

async function run(s: Source): Promise<void> {
  const started = s.read(1);
  s.log.push("started");
  console.log(await started, await s.load("a"), await s.later(2));
  try {
    console.log(await s.read(2));
  } catch (e) {
    console.log("caught", (e as Error).message);
  }
  console.log(s.log.join(" | "));
}

async function main(): Promise<void> {
  for (const s of [new Slow(), new Failing(), new Plain()]) await run(s);
  const direct = new Slow();
  console.log(await direct.later(3), await direct.load("b"));
  const reads = await Promise.all([new Slow(), new Plain()].map((s: Source) => s.read(7)));
  console.log(reads.join());
}
void main();
