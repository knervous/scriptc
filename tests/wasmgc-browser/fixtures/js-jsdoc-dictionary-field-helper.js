// A class whose dictionary field is documented with one value type and written with others: three.js's RenderObject
// documents `attributesId` as `?Object<string, number>` and keys it to an interleaved buffer's uuid (a string) as well
// as to an attribute's id.
export class RenderRecord {

	constructor() {

		/**
		 * The attribute versions, by attribute name.
		 *
		 * @type {?Object<string, number>}
		 * @default null
		 */
		this.attributesId = null;

	}

	update( names ) {

		const attributesId = {};

		for ( const name of names ) attributesId[ name ] = name.startsWith( "i" ) ? "uuid-" + name : name.length;

		this.attributesId = attributesId;

		return this;

	}

	describe() {

		const ids = this.attributesId;
		if ( ids === null ) return "none";
		let text = "";
		for ( const key in ids ) text += `${ text ? ", " : "" }${ key }=${ ids[ key ] } (${ typeof ids[ key ] })`;
		return text;

	}

}
