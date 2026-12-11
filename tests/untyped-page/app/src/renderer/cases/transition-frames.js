// A CSS transition runs frame by frame: run.mjs counts the native window's frames while it runs (SCRIPTC_HOST_TRACE_PAINT
// on `#growing-bar.grown`), in a quiet stretch of INPUT (1.8 s to 2.1 s, between the drag's release and the next click).
const bar = document.createElement("div");
bar.id = "growing-bar";
bar.style.cssText = "position:fixed;left:0;top:560px;width:10px;height:10px;z-index:99999;background:#0000ff;transition:width 300ms linear";
document.body.append(bar);
setTimeout(() => { bar.className = "grown"; bar.style.width = "300px"; }, 1800);
