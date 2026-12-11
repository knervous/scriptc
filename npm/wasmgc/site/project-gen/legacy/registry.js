/* registry.js: named values in a string-keyed map, looked up without regard to case, with aliases. The desk keeps its
 * coupons here; anything else that needs a name -> value table can too. */

function Registry(label) {
  this.label = label;
  this.entries = {};    // upper-cased name -> { name, value, uses }
  this.aliases = {};    // upper-cased alias -> upper-cased name
}

Registry.prototype.key = function (name) {
  var k = String(name).toUpperCase();
  return Object.prototype.hasOwnProperty.call(this.aliases, k) ? this.aliases[k] : k;
};

/** register(name, value) or register({ name: value, ... }): answers the registry, to chain. */
Registry.prototype.register = function (name, value) {
  if (typeof name === "object") {
    for (var each in name) this.register(each, name[each]);
    return this;
  }
  this.entries[this.key(name)] = { name: name, value: value, uses: 0 };
  return this;
};

Registry.prototype.alias = function (alias, name) {
  this.aliases[String(alias).toUpperCase()] = this.key(name);
  return this;
};

/** The value registered under `name`, or `otherwise` (undefined when not given). */
Registry.prototype.lookup = function (name, otherwise) {
  var entry = this.entries[this.key(name)];
  if (!entry) return otherwise;
  entry.uses++;
  return entry.value;
};

/** "coupons: SPRING10 x2, BULB5 x0" */
Registry.prototype.describe = function () {
  var parts = [];
  for (var k in this.entries) parts.push(this.entries[k].name + " x" + this.entries[k].uses);
  return this.label + ": " + parts.join(", ");
};

export default Registry;
