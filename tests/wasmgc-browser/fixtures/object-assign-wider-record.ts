// @options: {"interfaceClassArms": true}
// Object.assign from a source whose type a wider record also fits (a waypoint passed as a point): the plain record copies.
interface Point { x: number; y: number; z: number }
interface Stop extends Point { heading: number }

class Watched implements Point {
  writes = 0;
  #x = 0; #y = 0; #z = 0;
  get x(): number { return this.#x; }
  set x(value: number) { this.#x = value; this.writes++; }
  get y(): number { return this.#y; }
  set y(value: number) { this.#y = value; this.writes++; }
  get z(): number { return this.#z; }
  set z(value: number) { this.#z = value; this.writes++; }
}

class Orbit {
  readonly target: Point = { x: 1, y: 2, z: 3 };
  readonly camera: { target: Point; position: Point };
  constructor(camera: { target: Point; position: Point }) { this.camera = camera; }
  update(): void {
    const { target } = this;
    Object.assign(this.camera.target, target);
    Object.assign(this.camera.position, { x: target.x + 1, y: target.y, z: target.z });
  }
}

const stops: Stop[] = [{ x: 4, y: 5, z: 6, heading: 90 }];
const far = (p: Point): string => `${p.x} ${p.y} ${p.z}`;
console.log(stops.map(far).join("; "), far(new Watched()));

const watched = new Watched();
const orbit = new Orbit({ target: watched, position: { x: 0, y: 0, z: 0 } });
orbit.update();
console.log(far(watched), watched.writes, far(orbit.camera.position));
orbit.target.y = 9;
orbit.update();
console.log(far(watched), watched.writes, far(orbit.camera.position));

