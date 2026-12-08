// A function value that is either a builtin or a bound host function, kept in a field and called.
const hasPerformanceNow = globalThis.performance && typeof globalThis.performance.now === "function";
class StopWatch {
  static create(highResolution) { return new StopWatch(highResolution); }
  constructor(highResolution) {
    this._now = hasPerformanceNow && highResolution === false ? Date.now : globalThis.performance.now.bind(globalThis.performance);
    this._startTime = this._now();
    this._stopTime = -1;
  }
  stop() { this._stopTime = this._now(); }
  elapsed() { if (this._stopTime !== -1) return this._stopTime - this._startTime; return this._now() - this._startTime; }
}
setTimeout(() => {
  const a = StopWatch.create(), b = StopWatch.create(false);
  a.stop(); b.stop();
  console.log(a.elapsed() >= 0, b.elapsed() >= 0, a._startTime < 1e9, b._startTime > 1e12);
}, 0);
