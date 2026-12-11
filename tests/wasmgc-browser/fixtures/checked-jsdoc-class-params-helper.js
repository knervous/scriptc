export class Vec {
  /**
   * @param {number} x
   * @param {number} y
   */
  constructor(x, y) {
    this.x = x;
    this.y = y;
  }

  /**
   * @param {Vec} v
   * @returns {Vec}
   */
  copy(v) {
    this.x = v.x;
    this.y = v.y;
    return this;
  }

  /**
   * @param {Vec} v
   * @returns {number}
   */
  dot(v) {
    return this.x * v.x + this.y * v.y;
  }

  /**
   * @param {Vec} v
   * @returns {string}
   */
  describe(v) {
    return v.name() + ":" + v.x + "," + v.y;
  }

  name() {
    return "Vec";
  }
}

export class Scaled extends Vec {
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} k
   */
  constructor(x, y, k) {
    super(x, y);
    this.k = k;
  }

  name() {
    return "Scaled" + this.k;
  }
}

/**
 * @param {(line: string) => void} log
 * @param {(x: number, y: number) => Vec} makeMirror
 * @param {(v: Vec) => void} deleteX
 */
export function run(log, makeMirror, deleteX) {
  const a = new Vec(1, 2), b = new Vec(3, 4);
  log(`dot ${a.dot(b)}`);
  log(`copy ${new Vec(0, 0).copy(b).x}`);
  log(`subclass ${a.describe(new Scaled(5, 6, 2))} ${a.dot(new Scaled(5, 6, 2))}`);
  const m = makeMirror(7, 8);
  log(`accessor ${a.dot(m)} ${a.describe(m)} ${new Vec(0, 0).copy(m).x}`);
  const d = new Vec(9, 10);
  deleteX(d);
  log(`deleted ${a.dot(d)} ${a.describe(d)}`);
  const plain = { x: 2, y: 3, name() { return "plain"; } };
  log(`plain ${a.dot(/** @type {any} */ (plain))} ${a.describe(/** @type {any} */ (plain))}`);
  const made = Object.create(Vec.prototype);
  made.x = 4;
  made.y = 5;
  log(`prototype only ${a.dot(made)} ${made instanceof Vec}`);
  try {
    a.dot(/** @type {any} */ (undefined));
  } catch (e) {
    log(`undefined threw ${/** @type {Error} */ (e).constructor.name}`);
  }
  log(`number ${a.dot(/** @type {any} */ (5))}`);
}
