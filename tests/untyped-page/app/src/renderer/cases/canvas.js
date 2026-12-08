// @ts-nocheck
const canvas = document.createElement("canvas"); canvas.width = 20; canvas.height = 10;
const ctx = canvas.getContext("2d"), at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].join();
ctx.fillStyle = "#336699"; ctx.fillRect(2, 2, 6, 4); console.log(at(1, 1), at(2, 2), at(7, 5), at(8, 5), ctx.fillStyle);
ctx.fillStyle = "rgba(255, 0, 0, 0.5)"; ctx.fillRect(4, 2, 1, 1); console.log(at(4, 2), ctx.fillStyle); ctx.fillStyle = "nonsense"; console.log(ctx.fillStyle);
ctx.clearRect(2, 2, 1, 1); console.log(at(2, 2), at(3, 2));
ctx.beginPath(); ctx.strokeStyle = "lime"; ctx.lineWidth = 1; ctx.moveTo(12.5, 0); ctx.lineTo(12.5, 10); ctx.stroke(); console.log(at(12, 5), at(13, 5), at(11, 5));
ctx.save(); ctx.scale(2, 2); ctx.fillStyle = "#000"; ctx.fillRect(8, 0, 1, 1); ctx.restore(); console.log(at(16, 0), at(17, 1), at(18, 0), ctx.fillStyle);
const image = ctx.createImageData(3, 2); image.data[0] = 300; image.data[3] = 255; image.data.set([1, 2, 3, 255], 12); ctx.putImageData(image, 0, 8, 0, 0, 1, 2); console.log(image.width, image.data.length, at(0, 8), at(0, 9), at(1, 8));
ctx.font = "16px Menlo"; const one = ctx.measureText("n").width, ten = ctx.measureText("nnnnnnnnnn").width; console.log(Math.round(one), Math.round(ten / one), ctx.font);
canvas.width = 5; console.log(at(0, 8), ctx.fillStyle, ctx.canvas === canvas, canvas.getContext("webgl9"));
