// instanceof against JavaScript classes (a subclass, an Error subclass, an empty class) for instances made in
// JavaScript and in typed code, tested from both sides.
import { Shape, Square, Crumb, Bare, samples, table } from "./js-class-instanceof-helper.js";
const made = samples();
console.log(table(made));
const shape = new Shape(5), square = new Square(1), crumb = new Crumb("typed"), bare = new Bare();
console.log(table([shape, square, crumb, bare]));
console.log(square instanceof Shape, square instanceof Square, crumb instanceof Error, made[2] instanceof Crumb, made[0] instanceof Square, made[1] instanceof Shape);
const err: Error = crumb;
console.log(err instanceof Crumb, err.message, crumb.where, square.size + square.sides);
