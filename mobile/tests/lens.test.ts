import assert from 'node:assert/strict';
import test from 'node:test';
import { isDouble, isTap, pinched, zoomLabel } from '../src/studio/lens';
test('a pinch zooms from where it was and stops at both ends', () => {
  assert.equal(pinched(1, 100, 200), 2);
  assert.equal(pinched(2, 100, 50), 1);
  assert.equal(pinched(2, 200, 100), 1);
  assert.equal(pinched(3, 100, 900), 8);
  assert.equal(pinched(1.5, 0, 300), 1.5);
  assert.equal(pinched(1.5, 100, NaN), 1.5);
});
test('a pinch goes as wide and as close as the camera in use', () => {
  assert.equal(pinched(1, 200, 80, 0.5, 25), 0.5);
  assert.equal(pinched(10, 100, 400, 0.5, 25), 25);
  assert.equal(pinched(1, 200, 160, 0.5, 25), 0.8);
});
test('the label rounds to a tenth and drops an empty one', () => {
  assert.equal(zoomLabel(1), '1×');
  assert.equal(zoomLabel(1.96), '2×');
  assert.equal(zoomLabel(2.34), '2.3×');
});
test('only two quick taps in one place are a double tap', () => {
  const at = (x: number, y: number, t: number) => ({ x, y, at: t });
  assert.ok(isTap(at(10, 10, 0), at(12, 11, 90)));
  assert.ok(!isTap(at(10, 10, 0), at(10, 10, 500)));
  assert.ok(!isTap(at(10, 10, 0), at(60, 10, 90)));
  assert.ok(!isDouble(null, at(10, 10, 90)));
  assert.ok(isDouble(at(10, 10, 0), at(20, 14, 200)));
  assert.ok(!isDouble(at(10, 10, 0), at(20, 14, 600)));
  assert.ok(!isDouble(at(10, 10, 0), at(200, 14, 200)));
});
