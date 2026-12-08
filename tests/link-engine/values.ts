// Values as arguments and answers: read, written to, made by the engine, in arrays. Ordinary three.js code: it prints the
// same with the published package.
import { Color, FogExp2, Group, LineCurve3, Matrix4, Scene, Triangle, Vector3 } from "three";

const show = (v: Vector3): string => v.x + "," + v.y + "," + v.z;

const scene = new Scene(), group = new Group();
scene.add(group);
scene.position.set(1, 2, 3);
group.position.set(10, 20, 30);

// A target is written to, and is the answer.
const target = new Vector3(7, 7, 7);
console.log("target", group.getWorldPosition(target) === target, show(target));
// One that is read and written.
const point = new Vector3(0.5, -0.5, 0.25);
console.log("in and out", group.localToWorld(point) === point, show(point));
// A place in the engine, as a source that a call leaves alone and as a target.
group.localToWorld(scene.position);
console.log("in place", show(scene.position), show(group.position));
// Optional arguments: the engine makes the answer, or writes to the one it gets.
const curve = new LineCurve3(new Vector3(0, 0, 0), new Vector3(4, 8, 12));
const made = curve.getPoint(0.25), given = curve.getPoint(0.5, target);
made.x += 1;
console.log("optional", show(made), given === target, show(given), show(curve.getPoint(0.25)));
curve.v2.x = 8;
console.log("array answer", curve.getPoints(2).map(show).join(" "), curve.getPoints().length);

const triangle = new Triangle(new Vector3(0, 0, 0), new Vector3(3, 0, 0), new Vector3(0, 4, 0));
console.log("triangle", triangle.getArea(), show(triangle.getMidpoint(new Vector3())));
const points: Vector3[] = [];
for (let i = 0; i < 40; i++) points.push(new Vector3(i, i * i, 0));
console.log("array argument", triangle.setFromPointsAndIndices(points, 1, 39, 2) === triangle, triangle.getArea(), show(triangle.a));
triangle.a.x = -0;
console.log("negative zero", Object.is(triangle.a.x, -0));

const fog = new FogExp2(0x336699, 0.5), other = new FogExp2(new Color(0xff0080));
console.log("colour", fog.color.getHex().toString(16), fog.density, other.color.getHex().toString(16), other.density);

group.applyMatrix4(new Matrix4().makeTranslation(1, 1, 1));
scene.updateMatrixWorld(true);
console.log("matrix", show(group.position), group.matrixWorld.elements.join(" "));

// A value, or its numbers.
const facing = (): string => { const d = group.getWorldDirection(target); return d.x.toFixed(3) + "," + d.y.toFixed(3) + "," + d.z.toFixed(3); };
group.lookAt(new Vector3(12, 25, 39));
const first = facing();
group.lookAt(17, 23, 34);
console.log("look at", first, facing());
