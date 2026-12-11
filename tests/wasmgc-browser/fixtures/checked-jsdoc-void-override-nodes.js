// @ts-nocheck
// As three.js's Node.update: an abstract method that returns nothing, documented as returning an optional boolean (a
// description, so an untyped return), and overrides that return nothing either. (Unchecked, as the package is: the
// checker calls a documented return without a return statement an error.)
export class Base {
  constructor() {
    this.count = 0;
    this.label = "Base";
  }

  /**
   * @abstract
   * @param {number} frame
   * @returns {?boolean} Whether it updated.
   */
  update( /*frame*/ ) {
    this.count = -1;
  }
}

export class Counter extends Base {
  constructor() {
    super();
    this.label = "Counter";
  }

  /** @param {number} frame */
  update(frame) {
    this.count += frame;
  }
}

export class Early extends Base {
  constructor() {
    super();
    this.label = "Early";
  }

  /** @param {number} frame */
  update(frame) {
    if (frame < 0) return;
    this.count = frame;
  }
}

// An override of an override that returns nothing.
export class Later extends Early {
  constructor() {
    super();
    this.label = "Later";
  }

  update() {
    this.count = 7;
  }
}
