// A class of an import cycle member used before its class statement ran: construction, a static field, a static method and
// instanceof throw Node's ReferenceError, under the name the importer gave the class, and work once the statement ran.
import { Shape, makeShape } from "./cycle-class-early-lib/shapes.ts";
console.log("main", new Shape("main").describe(), makeShape().describe(), Shape.made);
