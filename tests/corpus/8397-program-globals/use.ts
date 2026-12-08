export function draw(text: string): number {
  if (typeof drawingPage === "undefined") return 0;
  const canvas: DrawnCanvas = drawingPage.createElement("canvas"), context = canvas.getContext("2d");
  if (context === null) return 0;
  context.colour = "#fff";
  context.fillText(text, canvas.width / 2);
  return canvas.width;
}
