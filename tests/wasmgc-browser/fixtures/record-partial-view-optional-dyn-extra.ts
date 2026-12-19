// A record that flows into a wider intersection takes slots for the wider
// type's optional fields. An optional `unknown` one stays absent until it is
// written, also once some record literal elsewhere is asserted to the narrow
// type (a partial view, whose unwritten required fields throw when read):
// reading the absent field yields undefined, and `in` answers false.
// A WasmGC fixture: the native lane refuses its writes through a type assertion (SC1090, upstream's rule there,
// in 0.7.0 as now), so the differential corpus, which runs every program natively, cannot hold it.
interface Camera {
  x: number;
}

interface Stage {
  camera: Camera | null;
  name: string;
  layers: number[];
}

interface StageCache {
  memo?: unknown;
  count?: number;
}

function makeStage(name: string): Stage {
  return { camera: null, name, layers: [] };
}

function readMemo(stage: Stage): string {
  const cached = stage as Stage & StageCache;
  const memo = typeof cached.memo === "string" ? cached.memo : "none";
  return `${memo} ${cached.count ?? -1} ${"memo" in cached}`;
}

function writeMemo(stage: Stage, value: unknown): void {
  const cached = stage as Stage & StageCache;
  cached.memo = value;
  cached.count = (cached.count ?? 0) + 1;
}

function stageFor(stage: Stage, camera: Camera | null): Stage {
  return camera ? ({ camera } as Stage) : stage;
}

const stage = makeStage("main");
console.log("before", readMemo(stage));
writeMemo(stage, "ready");
console.log("after", readMemo(stage));
writeMemo(stage, 7);
console.log("again", readMemo(stage));
console.log("fallback", stageFor(stage, null).name, stageFor(stage, null).layers.length);
console.log("fresh", readMemo(makeStage("side")));
