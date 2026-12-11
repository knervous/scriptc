// Members of typed arrays and DataViews read where they are made, with no variable between (three.js's TSL decodes a
// base64 parameter as `Uint8Array.from( atob( base64 ), c => c.charCodeAt( 0 ) ).buffer`).

/** @param {string} base64 */
export function decoded( base64 ) {
	return Uint8Array.from( atob( base64 ), c => c.charCodeAt( 0 ) ).buffer;
}

export function sizes() {
	return [
		new Uint8Array( 4 ).buffer.byteLength,
		new Float32Array( 4 ).byteLength,
		new DataView( new ArrayBuffer( 8 ) ).byteLength,
		( new Int32Array( 3 ) ).BYTES_PER_ELEMENT,
		Float64Array.of( 1, 2, 3 ).byteOffset,
	].join( "," );
}
