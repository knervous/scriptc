// ES5 classes: Square and Circle extend Shape through Object.create.
function Shape(name) { this.name = name; }
function Square(side) { Shape.call(this, "square"); this.side = side; }
Square.prototype = Object.create(Shape.prototype);
Square.prototype.constructor = Square;
function Circle(r) { Shape.call(this, "circle"); this.r = r; }
Circle.prototype = Object.create(Shape.prototype);
Circle.prototype.constructor = Circle;
export function some() { return [new Square(2), new Circle(1), new Shape("blob"), { name: "plain" }]; }
export { Shape, Square, Circle };
