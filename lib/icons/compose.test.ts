import assert from "node:assert/strict";
import { test } from "node:test";
import { fits, inkOn, lettersOf, ownColour, place } from "./compose";

test("a picture is placed the same at every size, whole at zoom 1", () => {
  assert.deepEqual(place(200, 100, 100, { zoom: 1, x: 0, y: 0 }), { x: 0, y: 25, w: 100, h: 50 });
  assert.deepEqual(place(200, 100, 200, { zoom: 2, x: 0.25, y: 0 }), { x: -50, y: 0, w: 400, h: 200 });
});

test("it can't be dragged away or shrunk to nothing", () => {
  assert.deepEqual(fits({ zoom: 0.1, x: 3, y: -3 }, { w: 100, h: 100 }), { zoom: 0.5, x: 0.25, y: -0.25 });
  // zoomed in, it goes as far as its own edge
  assert.deepEqual(fits({ zoom: 3, x: 3, y: 0.1 }, { w: 100, h: 100 }), { zoom: 3, x: 1, y: 0.1 });
});

test("letters read on their colour, and come from the name", () => {
  assert.deepEqual(["#ffffff", "#f6da75", "#186add", "#000000"].map(inkOn), ["#000000", "#000000", "#ffffff", "#ffffff"]);
  assert.deepEqual(["Lumen Clinics", "bruh", "Dr. Priya Shetty", "praja ka pati", "!!"].map(lettersOf), ["LC", "B", "PS", "PK", ""]);
});

test("a picture's own colour is the one it has most of, not its white or its clear parts", () => {
  const px = (r: number, g: number, b: number, a: number, n: number) => Array.from({ length: n }, () => [r, g, b, a]).flat();
  assert.equal(ownColour([...px(255, 255, 255, 255, 6), ...px(15, 118, 110, 255, 4), ...px(200, 0, 0, 0, 40)]), "#0f766e");
  assert.equal(ownColour(px(0, 0, 0, 0, 9)), null);
});
