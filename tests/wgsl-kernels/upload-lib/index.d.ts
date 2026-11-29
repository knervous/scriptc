export interface Cloud { count: number; version: number; positions: Float64Array; colors: Float32Array; staging: Float32Array }
export function createCloud(capacity: number): Cloud;
export function addPoint(cloud: Cloud, x: number, y: number, z: number, r: number, g: number, b: number, a: number): number;
export function movePoint(cloud: Cloud, i: number, x: number, y: number, z: number): void;
export function pointX(cloud: Cloud, i: number): number;
export function uploadCloud(device: unknown, cloud: Cloud, buffer: unknown, uploaded: number, ox: number, oy: number, oz: number): number;
