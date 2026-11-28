// A class of a cycle member used before its class statement ran: every
// use (construction, a static member, a static method, instanceof, the
// class value) throws Node's ReferenceError, under the name the importer
// gave the class, and works once the declaration ran.
import { Shape, makeShape } from "./shapes.ts";
console.log("main", new Shape("main").describe(), makeShape().describe(), Shape.made);
