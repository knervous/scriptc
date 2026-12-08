import { Worker, isMainThread, parentPort } from "node:worker_threads";

// A cycle whose large frame (512 numbers live across the call) belongs to the function with one callee, which leaves the
// stack check to that callee. It still ends in a RangeError, on a small worker stack too.
function wide(n: number): number {
  const a0 = Math.sqrt(n + 0), a1 = Math.sqrt(n + 1), a2 = Math.sqrt(n + 2), a3 = Math.sqrt(n + 3), a4 = Math.sqrt(n + 4), a5 = Math.sqrt(n + 5), a6 = Math.sqrt(n + 6), a7 = Math.sqrt(n + 7), a8 = Math.sqrt(n + 8), a9 = Math.sqrt(n + 9), a10 = Math.sqrt(n + 10), a11 = Math.sqrt(n + 11), a12 = Math.sqrt(n + 12), a13 = Math.sqrt(n + 13), a14 = Math.sqrt(n + 14), a15 = Math.sqrt(n + 15);
  const a16 = Math.sqrt(n + 16), a17 = Math.sqrt(n + 17), a18 = Math.sqrt(n + 18), a19 = Math.sqrt(n + 19), a20 = Math.sqrt(n + 20), a21 = Math.sqrt(n + 21), a22 = Math.sqrt(n + 22), a23 = Math.sqrt(n + 23), a24 = Math.sqrt(n + 24), a25 = Math.sqrt(n + 25), a26 = Math.sqrt(n + 26), a27 = Math.sqrt(n + 27), a28 = Math.sqrt(n + 28), a29 = Math.sqrt(n + 29), a30 = Math.sqrt(n + 30), a31 = Math.sqrt(n + 31);
  const a32 = Math.sqrt(n + 32), a33 = Math.sqrt(n + 33), a34 = Math.sqrt(n + 34), a35 = Math.sqrt(n + 35), a36 = Math.sqrt(n + 36), a37 = Math.sqrt(n + 37), a38 = Math.sqrt(n + 38), a39 = Math.sqrt(n + 39), a40 = Math.sqrt(n + 40), a41 = Math.sqrt(n + 41), a42 = Math.sqrt(n + 42), a43 = Math.sqrt(n + 43), a44 = Math.sqrt(n + 44), a45 = Math.sqrt(n + 45), a46 = Math.sqrt(n + 46), a47 = Math.sqrt(n + 47);
  const a48 = Math.sqrt(n + 48), a49 = Math.sqrt(n + 49), a50 = Math.sqrt(n + 50), a51 = Math.sqrt(n + 51), a52 = Math.sqrt(n + 52), a53 = Math.sqrt(n + 53), a54 = Math.sqrt(n + 54), a55 = Math.sqrt(n + 55), a56 = Math.sqrt(n + 56), a57 = Math.sqrt(n + 57), a58 = Math.sqrt(n + 58), a59 = Math.sqrt(n + 59), a60 = Math.sqrt(n + 60), a61 = Math.sqrt(n + 61), a62 = Math.sqrt(n + 62), a63 = Math.sqrt(n + 63);
  const a64 = Math.sqrt(n + 64), a65 = Math.sqrt(n + 65), a66 = Math.sqrt(n + 66), a67 = Math.sqrt(n + 67), a68 = Math.sqrt(n + 68), a69 = Math.sqrt(n + 69), a70 = Math.sqrt(n + 70), a71 = Math.sqrt(n + 71), a72 = Math.sqrt(n + 72), a73 = Math.sqrt(n + 73), a74 = Math.sqrt(n + 74), a75 = Math.sqrt(n + 75), a76 = Math.sqrt(n + 76), a77 = Math.sqrt(n + 77), a78 = Math.sqrt(n + 78), a79 = Math.sqrt(n + 79);
  const a80 = Math.sqrt(n + 80), a81 = Math.sqrt(n + 81), a82 = Math.sqrt(n + 82), a83 = Math.sqrt(n + 83), a84 = Math.sqrt(n + 84), a85 = Math.sqrt(n + 85), a86 = Math.sqrt(n + 86), a87 = Math.sqrt(n + 87), a88 = Math.sqrt(n + 88), a89 = Math.sqrt(n + 89), a90 = Math.sqrt(n + 90), a91 = Math.sqrt(n + 91), a92 = Math.sqrt(n + 92), a93 = Math.sqrt(n + 93), a94 = Math.sqrt(n + 94), a95 = Math.sqrt(n + 95);
  const a96 = Math.sqrt(n + 96), a97 = Math.sqrt(n + 97), a98 = Math.sqrt(n + 98), a99 = Math.sqrt(n + 99), a100 = Math.sqrt(n + 100), a101 = Math.sqrt(n + 101), a102 = Math.sqrt(n + 102), a103 = Math.sqrt(n + 103), a104 = Math.sqrt(n + 104), a105 = Math.sqrt(n + 105), a106 = Math.sqrt(n + 106), a107 = Math.sqrt(n + 107), a108 = Math.sqrt(n + 108), a109 = Math.sqrt(n + 109), a110 = Math.sqrt(n + 110), a111 = Math.sqrt(n + 111);
  const a112 = Math.sqrt(n + 112), a113 = Math.sqrt(n + 113), a114 = Math.sqrt(n + 114), a115 = Math.sqrt(n + 115), a116 = Math.sqrt(n + 116), a117 = Math.sqrt(n + 117), a118 = Math.sqrt(n + 118), a119 = Math.sqrt(n + 119), a120 = Math.sqrt(n + 120), a121 = Math.sqrt(n + 121), a122 = Math.sqrt(n + 122), a123 = Math.sqrt(n + 123), a124 = Math.sqrt(n + 124), a125 = Math.sqrt(n + 125), a126 = Math.sqrt(n + 126), a127 = Math.sqrt(n + 127);
  const a128 = Math.sqrt(n + 128), a129 = Math.sqrt(n + 129), a130 = Math.sqrt(n + 130), a131 = Math.sqrt(n + 131), a132 = Math.sqrt(n + 132), a133 = Math.sqrt(n + 133), a134 = Math.sqrt(n + 134), a135 = Math.sqrt(n + 135), a136 = Math.sqrt(n + 136), a137 = Math.sqrt(n + 137), a138 = Math.sqrt(n + 138), a139 = Math.sqrt(n + 139), a140 = Math.sqrt(n + 140), a141 = Math.sqrt(n + 141), a142 = Math.sqrt(n + 142), a143 = Math.sqrt(n + 143);
  const a144 = Math.sqrt(n + 144), a145 = Math.sqrt(n + 145), a146 = Math.sqrt(n + 146), a147 = Math.sqrt(n + 147), a148 = Math.sqrt(n + 148), a149 = Math.sqrt(n + 149), a150 = Math.sqrt(n + 150), a151 = Math.sqrt(n + 151), a152 = Math.sqrt(n + 152), a153 = Math.sqrt(n + 153), a154 = Math.sqrt(n + 154), a155 = Math.sqrt(n + 155), a156 = Math.sqrt(n + 156), a157 = Math.sqrt(n + 157), a158 = Math.sqrt(n + 158), a159 = Math.sqrt(n + 159);
  const a160 = Math.sqrt(n + 160), a161 = Math.sqrt(n + 161), a162 = Math.sqrt(n + 162), a163 = Math.sqrt(n + 163), a164 = Math.sqrt(n + 164), a165 = Math.sqrt(n + 165), a166 = Math.sqrt(n + 166), a167 = Math.sqrt(n + 167), a168 = Math.sqrt(n + 168), a169 = Math.sqrt(n + 169), a170 = Math.sqrt(n + 170), a171 = Math.sqrt(n + 171), a172 = Math.sqrt(n + 172), a173 = Math.sqrt(n + 173), a174 = Math.sqrt(n + 174), a175 = Math.sqrt(n + 175);
  const a176 = Math.sqrt(n + 176), a177 = Math.sqrt(n + 177), a178 = Math.sqrt(n + 178), a179 = Math.sqrt(n + 179), a180 = Math.sqrt(n + 180), a181 = Math.sqrt(n + 181), a182 = Math.sqrt(n + 182), a183 = Math.sqrt(n + 183), a184 = Math.sqrt(n + 184), a185 = Math.sqrt(n + 185), a186 = Math.sqrt(n + 186), a187 = Math.sqrt(n + 187), a188 = Math.sqrt(n + 188), a189 = Math.sqrt(n + 189), a190 = Math.sqrt(n + 190), a191 = Math.sqrt(n + 191);
  const a192 = Math.sqrt(n + 192), a193 = Math.sqrt(n + 193), a194 = Math.sqrt(n + 194), a195 = Math.sqrt(n + 195), a196 = Math.sqrt(n + 196), a197 = Math.sqrt(n + 197), a198 = Math.sqrt(n + 198), a199 = Math.sqrt(n + 199), a200 = Math.sqrt(n + 200), a201 = Math.sqrt(n + 201), a202 = Math.sqrt(n + 202), a203 = Math.sqrt(n + 203), a204 = Math.sqrt(n + 204), a205 = Math.sqrt(n + 205), a206 = Math.sqrt(n + 206), a207 = Math.sqrt(n + 207);
  const a208 = Math.sqrt(n + 208), a209 = Math.sqrt(n + 209), a210 = Math.sqrt(n + 210), a211 = Math.sqrt(n + 211), a212 = Math.sqrt(n + 212), a213 = Math.sqrt(n + 213), a214 = Math.sqrt(n + 214), a215 = Math.sqrt(n + 215), a216 = Math.sqrt(n + 216), a217 = Math.sqrt(n + 217), a218 = Math.sqrt(n + 218), a219 = Math.sqrt(n + 219), a220 = Math.sqrt(n + 220), a221 = Math.sqrt(n + 221), a222 = Math.sqrt(n + 222), a223 = Math.sqrt(n + 223);
  const a224 = Math.sqrt(n + 224), a225 = Math.sqrt(n + 225), a226 = Math.sqrt(n + 226), a227 = Math.sqrt(n + 227), a228 = Math.sqrt(n + 228), a229 = Math.sqrt(n + 229), a230 = Math.sqrt(n + 230), a231 = Math.sqrt(n + 231), a232 = Math.sqrt(n + 232), a233 = Math.sqrt(n + 233), a234 = Math.sqrt(n + 234), a235 = Math.sqrt(n + 235), a236 = Math.sqrt(n + 236), a237 = Math.sqrt(n + 237), a238 = Math.sqrt(n + 238), a239 = Math.sqrt(n + 239);
  const a240 = Math.sqrt(n + 240), a241 = Math.sqrt(n + 241), a242 = Math.sqrt(n + 242), a243 = Math.sqrt(n + 243), a244 = Math.sqrt(n + 244), a245 = Math.sqrt(n + 245), a246 = Math.sqrt(n + 246), a247 = Math.sqrt(n + 247), a248 = Math.sqrt(n + 248), a249 = Math.sqrt(n + 249), a250 = Math.sqrt(n + 250), a251 = Math.sqrt(n + 251), a252 = Math.sqrt(n + 252), a253 = Math.sqrt(n + 253), a254 = Math.sqrt(n + 254), a255 = Math.sqrt(n + 255);
  const a256 = Math.sqrt(n + 256), a257 = Math.sqrt(n + 257), a258 = Math.sqrt(n + 258), a259 = Math.sqrt(n + 259), a260 = Math.sqrt(n + 260), a261 = Math.sqrt(n + 261), a262 = Math.sqrt(n + 262), a263 = Math.sqrt(n + 263), a264 = Math.sqrt(n + 264), a265 = Math.sqrt(n + 265), a266 = Math.sqrt(n + 266), a267 = Math.sqrt(n + 267), a268 = Math.sqrt(n + 268), a269 = Math.sqrt(n + 269), a270 = Math.sqrt(n + 270), a271 = Math.sqrt(n + 271);
  const a272 = Math.sqrt(n + 272), a273 = Math.sqrt(n + 273), a274 = Math.sqrt(n + 274), a275 = Math.sqrt(n + 275), a276 = Math.sqrt(n + 276), a277 = Math.sqrt(n + 277), a278 = Math.sqrt(n + 278), a279 = Math.sqrt(n + 279), a280 = Math.sqrt(n + 280), a281 = Math.sqrt(n + 281), a282 = Math.sqrt(n + 282), a283 = Math.sqrt(n + 283), a284 = Math.sqrt(n + 284), a285 = Math.sqrt(n + 285), a286 = Math.sqrt(n + 286), a287 = Math.sqrt(n + 287);
  const a288 = Math.sqrt(n + 288), a289 = Math.sqrt(n + 289), a290 = Math.sqrt(n + 290), a291 = Math.sqrt(n + 291), a292 = Math.sqrt(n + 292), a293 = Math.sqrt(n + 293), a294 = Math.sqrt(n + 294), a295 = Math.sqrt(n + 295), a296 = Math.sqrt(n + 296), a297 = Math.sqrt(n + 297), a298 = Math.sqrt(n + 298), a299 = Math.sqrt(n + 299), a300 = Math.sqrt(n + 300), a301 = Math.sqrt(n + 301), a302 = Math.sqrt(n + 302), a303 = Math.sqrt(n + 303);
  const a304 = Math.sqrt(n + 304), a305 = Math.sqrt(n + 305), a306 = Math.sqrt(n + 306), a307 = Math.sqrt(n + 307), a308 = Math.sqrt(n + 308), a309 = Math.sqrt(n + 309), a310 = Math.sqrt(n + 310), a311 = Math.sqrt(n + 311), a312 = Math.sqrt(n + 312), a313 = Math.sqrt(n + 313), a314 = Math.sqrt(n + 314), a315 = Math.sqrt(n + 315), a316 = Math.sqrt(n + 316), a317 = Math.sqrt(n + 317), a318 = Math.sqrt(n + 318), a319 = Math.sqrt(n + 319);
  const a320 = Math.sqrt(n + 320), a321 = Math.sqrt(n + 321), a322 = Math.sqrt(n + 322), a323 = Math.sqrt(n + 323), a324 = Math.sqrt(n + 324), a325 = Math.sqrt(n + 325), a326 = Math.sqrt(n + 326), a327 = Math.sqrt(n + 327), a328 = Math.sqrt(n + 328), a329 = Math.sqrt(n + 329), a330 = Math.sqrt(n + 330), a331 = Math.sqrt(n + 331), a332 = Math.sqrt(n + 332), a333 = Math.sqrt(n + 333), a334 = Math.sqrt(n + 334), a335 = Math.sqrt(n + 335);
  const a336 = Math.sqrt(n + 336), a337 = Math.sqrt(n + 337), a338 = Math.sqrt(n + 338), a339 = Math.sqrt(n + 339), a340 = Math.sqrt(n + 340), a341 = Math.sqrt(n + 341), a342 = Math.sqrt(n + 342), a343 = Math.sqrt(n + 343), a344 = Math.sqrt(n + 344), a345 = Math.sqrt(n + 345), a346 = Math.sqrt(n + 346), a347 = Math.sqrt(n + 347), a348 = Math.sqrt(n + 348), a349 = Math.sqrt(n + 349), a350 = Math.sqrt(n + 350), a351 = Math.sqrt(n + 351);
  const a352 = Math.sqrt(n + 352), a353 = Math.sqrt(n + 353), a354 = Math.sqrt(n + 354), a355 = Math.sqrt(n + 355), a356 = Math.sqrt(n + 356), a357 = Math.sqrt(n + 357), a358 = Math.sqrt(n + 358), a359 = Math.sqrt(n + 359), a360 = Math.sqrt(n + 360), a361 = Math.sqrt(n + 361), a362 = Math.sqrt(n + 362), a363 = Math.sqrt(n + 363), a364 = Math.sqrt(n + 364), a365 = Math.sqrt(n + 365), a366 = Math.sqrt(n + 366), a367 = Math.sqrt(n + 367);
  const a368 = Math.sqrt(n + 368), a369 = Math.sqrt(n + 369), a370 = Math.sqrt(n + 370), a371 = Math.sqrt(n + 371), a372 = Math.sqrt(n + 372), a373 = Math.sqrt(n + 373), a374 = Math.sqrt(n + 374), a375 = Math.sqrt(n + 375), a376 = Math.sqrt(n + 376), a377 = Math.sqrt(n + 377), a378 = Math.sqrt(n + 378), a379 = Math.sqrt(n + 379), a380 = Math.sqrt(n + 380), a381 = Math.sqrt(n + 381), a382 = Math.sqrt(n + 382), a383 = Math.sqrt(n + 383);
  const a384 = Math.sqrt(n + 384), a385 = Math.sqrt(n + 385), a386 = Math.sqrt(n + 386), a387 = Math.sqrt(n + 387), a388 = Math.sqrt(n + 388), a389 = Math.sqrt(n + 389), a390 = Math.sqrt(n + 390), a391 = Math.sqrt(n + 391), a392 = Math.sqrt(n + 392), a393 = Math.sqrt(n + 393), a394 = Math.sqrt(n + 394), a395 = Math.sqrt(n + 395), a396 = Math.sqrt(n + 396), a397 = Math.sqrt(n + 397), a398 = Math.sqrt(n + 398), a399 = Math.sqrt(n + 399);
  const a400 = Math.sqrt(n + 400), a401 = Math.sqrt(n + 401), a402 = Math.sqrt(n + 402), a403 = Math.sqrt(n + 403), a404 = Math.sqrt(n + 404), a405 = Math.sqrt(n + 405), a406 = Math.sqrt(n + 406), a407 = Math.sqrt(n + 407), a408 = Math.sqrt(n + 408), a409 = Math.sqrt(n + 409), a410 = Math.sqrt(n + 410), a411 = Math.sqrt(n + 411), a412 = Math.sqrt(n + 412), a413 = Math.sqrt(n + 413), a414 = Math.sqrt(n + 414), a415 = Math.sqrt(n + 415);
  const a416 = Math.sqrt(n + 416), a417 = Math.sqrt(n + 417), a418 = Math.sqrt(n + 418), a419 = Math.sqrt(n + 419), a420 = Math.sqrt(n + 420), a421 = Math.sqrt(n + 421), a422 = Math.sqrt(n + 422), a423 = Math.sqrt(n + 423), a424 = Math.sqrt(n + 424), a425 = Math.sqrt(n + 425), a426 = Math.sqrt(n + 426), a427 = Math.sqrt(n + 427), a428 = Math.sqrt(n + 428), a429 = Math.sqrt(n + 429), a430 = Math.sqrt(n + 430), a431 = Math.sqrt(n + 431);
  const a432 = Math.sqrt(n + 432), a433 = Math.sqrt(n + 433), a434 = Math.sqrt(n + 434), a435 = Math.sqrt(n + 435), a436 = Math.sqrt(n + 436), a437 = Math.sqrt(n + 437), a438 = Math.sqrt(n + 438), a439 = Math.sqrt(n + 439), a440 = Math.sqrt(n + 440), a441 = Math.sqrt(n + 441), a442 = Math.sqrt(n + 442), a443 = Math.sqrt(n + 443), a444 = Math.sqrt(n + 444), a445 = Math.sqrt(n + 445), a446 = Math.sqrt(n + 446), a447 = Math.sqrt(n + 447);
  const a448 = Math.sqrt(n + 448), a449 = Math.sqrt(n + 449), a450 = Math.sqrt(n + 450), a451 = Math.sqrt(n + 451), a452 = Math.sqrt(n + 452), a453 = Math.sqrt(n + 453), a454 = Math.sqrt(n + 454), a455 = Math.sqrt(n + 455), a456 = Math.sqrt(n + 456), a457 = Math.sqrt(n + 457), a458 = Math.sqrt(n + 458), a459 = Math.sqrt(n + 459), a460 = Math.sqrt(n + 460), a461 = Math.sqrt(n + 461), a462 = Math.sqrt(n + 462), a463 = Math.sqrt(n + 463);
  const a464 = Math.sqrt(n + 464), a465 = Math.sqrt(n + 465), a466 = Math.sqrt(n + 466), a467 = Math.sqrt(n + 467), a468 = Math.sqrt(n + 468), a469 = Math.sqrt(n + 469), a470 = Math.sqrt(n + 470), a471 = Math.sqrt(n + 471), a472 = Math.sqrt(n + 472), a473 = Math.sqrt(n + 473), a474 = Math.sqrt(n + 474), a475 = Math.sqrt(n + 475), a476 = Math.sqrt(n + 476), a477 = Math.sqrt(n + 477), a478 = Math.sqrt(n + 478), a479 = Math.sqrt(n + 479);
  const a480 = Math.sqrt(n + 480), a481 = Math.sqrt(n + 481), a482 = Math.sqrt(n + 482), a483 = Math.sqrt(n + 483), a484 = Math.sqrt(n + 484), a485 = Math.sqrt(n + 485), a486 = Math.sqrt(n + 486), a487 = Math.sqrt(n + 487), a488 = Math.sqrt(n + 488), a489 = Math.sqrt(n + 489), a490 = Math.sqrt(n + 490), a491 = Math.sqrt(n + 491), a492 = Math.sqrt(n + 492), a493 = Math.sqrt(n + 493), a494 = Math.sqrt(n + 494), a495 = Math.sqrt(n + 495);
  const a496 = Math.sqrt(n + 496), a497 = Math.sqrt(n + 497), a498 = Math.sqrt(n + 498), a499 = Math.sqrt(n + 499), a500 = Math.sqrt(n + 500), a501 = Math.sqrt(n + 501), a502 = Math.sqrt(n + 502), a503 = Math.sqrt(n + 503), a504 = Math.sqrt(n + 504), a505 = Math.sqrt(n + 505), a506 = Math.sqrt(n + 506), a507 = Math.sqrt(n + 507), a508 = Math.sqrt(n + 508), a509 = Math.sqrt(n + 509), a510 = Math.sqrt(n + 510), a511 = Math.sqrt(n + 511);
  let sum = narrow(n + 1);
  sum = sum * 1.5 + a0 - a1 - a2 - a3 - a4 - a5 - a6 - a7 - a8 - a9 - a10 - a11 - a12 - a13 - a14 - a15;
  sum = sum * 1.5 + a16 - a17 - a18 - a19 - a20 - a21 - a22 - a23 - a24 - a25 - a26 - a27 - a28 - a29 - a30 - a31;
  sum = sum * 1.5 + a32 - a33 - a34 - a35 - a36 - a37 - a38 - a39 - a40 - a41 - a42 - a43 - a44 - a45 - a46 - a47;
  sum = sum * 1.5 + a48 - a49 - a50 - a51 - a52 - a53 - a54 - a55 - a56 - a57 - a58 - a59 - a60 - a61 - a62 - a63;
  sum = sum * 1.5 + a64 - a65 - a66 - a67 - a68 - a69 - a70 - a71 - a72 - a73 - a74 - a75 - a76 - a77 - a78 - a79;
  sum = sum * 1.5 + a80 - a81 - a82 - a83 - a84 - a85 - a86 - a87 - a88 - a89 - a90 - a91 - a92 - a93 - a94 - a95;
  sum = sum * 1.5 + a96 - a97 - a98 - a99 - a100 - a101 - a102 - a103 - a104 - a105 - a106 - a107 - a108 - a109 - a110 - a111;
  sum = sum * 1.5 + a112 - a113 - a114 - a115 - a116 - a117 - a118 - a119 - a120 - a121 - a122 - a123 - a124 - a125 - a126 - a127;
  sum = sum * 1.5 + a128 - a129 - a130 - a131 - a132 - a133 - a134 - a135 - a136 - a137 - a138 - a139 - a140 - a141 - a142 - a143;
  sum = sum * 1.5 + a144 - a145 - a146 - a147 - a148 - a149 - a150 - a151 - a152 - a153 - a154 - a155 - a156 - a157 - a158 - a159;
  sum = sum * 1.5 + a160 - a161 - a162 - a163 - a164 - a165 - a166 - a167 - a168 - a169 - a170 - a171 - a172 - a173 - a174 - a175;
  sum = sum * 1.5 + a176 - a177 - a178 - a179 - a180 - a181 - a182 - a183 - a184 - a185 - a186 - a187 - a188 - a189 - a190 - a191;
  sum = sum * 1.5 + a192 - a193 - a194 - a195 - a196 - a197 - a198 - a199 - a200 - a201 - a202 - a203 - a204 - a205 - a206 - a207;
  sum = sum * 1.5 + a208 - a209 - a210 - a211 - a212 - a213 - a214 - a215 - a216 - a217 - a218 - a219 - a220 - a221 - a222 - a223;
  sum = sum * 1.5 + a224 - a225 - a226 - a227 - a228 - a229 - a230 - a231 - a232 - a233 - a234 - a235 - a236 - a237 - a238 - a239;
  sum = sum * 1.5 + a240 - a241 - a242 - a243 - a244 - a245 - a246 - a247 - a248 - a249 - a250 - a251 - a252 - a253 - a254 - a255;
  sum = sum * 1.5 + a256 - a257 - a258 - a259 - a260 - a261 - a262 - a263 - a264 - a265 - a266 - a267 - a268 - a269 - a270 - a271;
  sum = sum * 1.5 + a272 - a273 - a274 - a275 - a276 - a277 - a278 - a279 - a280 - a281 - a282 - a283 - a284 - a285 - a286 - a287;
  sum = sum * 1.5 + a288 - a289 - a290 - a291 - a292 - a293 - a294 - a295 - a296 - a297 - a298 - a299 - a300 - a301 - a302 - a303;
  sum = sum * 1.5 + a304 - a305 - a306 - a307 - a308 - a309 - a310 - a311 - a312 - a313 - a314 - a315 - a316 - a317 - a318 - a319;
  sum = sum * 1.5 + a320 - a321 - a322 - a323 - a324 - a325 - a326 - a327 - a328 - a329 - a330 - a331 - a332 - a333 - a334 - a335;
  sum = sum * 1.5 + a336 - a337 - a338 - a339 - a340 - a341 - a342 - a343 - a344 - a345 - a346 - a347 - a348 - a349 - a350 - a351;
  sum = sum * 1.5 + a352 - a353 - a354 - a355 - a356 - a357 - a358 - a359 - a360 - a361 - a362 - a363 - a364 - a365 - a366 - a367;
  sum = sum * 1.5 + a368 - a369 - a370 - a371 - a372 - a373 - a374 - a375 - a376 - a377 - a378 - a379 - a380 - a381 - a382 - a383;
  sum = sum * 1.5 + a384 - a385 - a386 - a387 - a388 - a389 - a390 - a391 - a392 - a393 - a394 - a395 - a396 - a397 - a398 - a399;
  sum = sum * 1.5 + a400 - a401 - a402 - a403 - a404 - a405 - a406 - a407 - a408 - a409 - a410 - a411 - a412 - a413 - a414 - a415;
  sum = sum * 1.5 + a416 - a417 - a418 - a419 - a420 - a421 - a422 - a423 - a424 - a425 - a426 - a427 - a428 - a429 - a430 - a431;
  sum = sum * 1.5 + a432 - a433 - a434 - a435 - a436 - a437 - a438 - a439 - a440 - a441 - a442 - a443 - a444 - a445 - a446 - a447;
  sum = sum * 1.5 + a448 - a449 - a450 - a451 - a452 - a453 - a454 - a455 - a456 - a457 - a458 - a459 - a460 - a461 - a462 - a463;
  sum = sum * 1.5 + a464 - a465 - a466 - a467 - a468 - a469 - a470 - a471 - a472 - a473 - a474 - a475 - a476 - a477 - a478 - a479;
  sum = sum * 1.5 + a480 - a481 - a482 - a483 - a484 - a485 - a486 - a487 - a488 - a489 - a490 - a491 - a492 - a493 - a494 - a495;
  sum = sum * 1.5 + a496 - a497 - a498 - a499 - a500 - a501 - a502 - a503 - a504 - a505 - a506 - a507 - a508 - a509 - a510 - a511;
  return sum;
}
function narrow(n: number): number {
  return n < 0 ? n : wide(n) + 1;
}
function attempt(): string {
  try {
    return String(wide(0));
  } catch (e) {
    return `${e instanceof RangeError} ${(e as Error).message} ${narrow(-1)}`;
  }
}
async function later(): Promise<string> {
  await Promise.resolve();
  return attempt();
}

if (isMainThread) {
  console.log("main", attempt());
  console.log("async", await later());
  const worker = new Worker(new URL(import.meta.url), { resourceLimits: { stackSizeMb: 1 } });
  worker.on("message", (text: string) => console.log("worker", text));
  worker.on("exit", (code: number) => console.log("exit", code));
} else {
  parentPort!.postMessage(attempt());
}
