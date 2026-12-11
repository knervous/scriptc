// Classes that name themselves inside (a static field made with the class, a factory's class expression), with kept
// names, and functions whose names are kept.
class Node {
  static root = new Node("root");
  static count = 0;
  constructor(name) { this.name = name; Node.count++; }
  static make(n) { return new Node(n); }
  clone() { return new Node(this.name + "'"); }
}
const Alias = Node;
console.log(Node.root.name, Node.count, Node.make("x").clone().name, Node.count, Alias === Node, Node.name);
function factory() { return class Inner { static self = Inner; who() { return Inner.name; } }; }
const K = factory();
console.log(new K().who(), K.self === K, K.name);
const named = function () {}, arrow = () => {};
console.log(named.name, arrow.name);
