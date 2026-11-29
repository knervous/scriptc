// A point-cloud library for the upload-kernel fixtures (tests/harness/wgsl-kernels.test.ts), written for them. Positions
// are f64 and colors f32, and every change bumps the cloud's version: `store` does not, its callers do, through
// `bump`. `uploadCloud` re-bases every point against an origin into a staging array of 8-float records (x, y, z, 1,
// r, g, b, a) and uploads the records, unless the caller already uploaded this version.
const F32 = Float32Array;
export function createCloud(capacity) {
	return { count: 0, version: 0, positions: new Float64Array(capacity * 3), colors: new F32(capacity * 4), staging: new F32(capacity * 8) };
}
function bump(cloud) {
	cloud.version = cloud.version + 1 | 0;
}
function store(cloud, i, x, y, z, r, g, b, a) {
	const p = cloud.positions, c = cloud.colors;
	p[i * 3] = x;
	p[i * 3 + 1] = y;
	p[i * 3 + 2] = z;
	c[i * 4] = r;
	c[i * 4 + 1] = g;
	c[i * 4 + 2] = b;
	c[i * 4 + 3] = a;
}
export function addPoint(cloud, x, y, z, r, g, b, a) {
	const i = cloud.count;
	cloud.count = i + 1;
	store(cloud, i, x, y, z, r, g, b, a);
	bump(cloud);
	return i;
}
export function movePoint(cloud, i, x, y, z) {
	const p = cloud.positions;
	p[i * 3] = x;
	p[i * 3 + 1] = y;
	p[i * 3 + 2] = z;
	bump(cloud);
}
export function pointX(cloud, i) {
	return cloud.positions[i * 3];
}
export function uploadCloud(device, cloud, buffer, uploaded, ox, oy, oz) {
	if (uploaded === cloud.version) return uploaded;
	const n = cloud.count, src = cloud.positions, col = cloud.colors, out = cloud.staging;
	for (let i = 0; i < n; i++) {
		const b = i * 8, a = i * 3;
		out[b] = src[a] - ox;
		out[b + 1] = src[a + 1] - oy;
		out[b + 2] = src[a + 2] - oz;
		out[b + 3] = 1;
		for (let k = 0; k < 4; k++) out[b + 4 + k] = col[i * 4 + k];
	}
	device.queue.writeBuffer(buffer, 0, out.buffer, out.byteOffset, n * 32);
	return cloud.version;
}
