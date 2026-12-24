import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LABEL_VI, guideFor, labelFor } from '../constants/wasteHandling.ts';

const data = JSON.parse(readFileSync(new URL('../agentic-rag/data/waste_guides.json', import.meta.url), 'utf8'));
const ids = new Set(data.map(entry => entry.id));
const classes = ['Electronics', 'biological', 'cardboard', 'clothes', 'glass', 'metal', 'paper', 'plastic', 'shoes', 'trash'];

test('all ten V2 Plus labels have distinct, source-backed guides', () => {
  assert.deepEqual(Object.keys(LABEL_VI), classes);
  for (const label of classes) {
    const guide = guideFor(label);
    assert.equal(labelFor(label), LABEL_VI[label]);
    assert.equal(guide.steps.length, 3);
    assert.ok(guide.summary && guide.destination);
    assert.ok(guide.steps.every(([title, detail]) => title && detail));
    assert.ok(guide.sources.length >= 2);
    for (const id of guide.sources) assert.ok(ids.has(id), `${label}: ${id}`);
    if (label !== 'trash') assert.notEqual(guide, guideFor('trash'));
  }
  assert.equal(guideFor('__proto__'), guideFor('trash'));
  assert.equal(labelFor('unknown'), 'Khác');
});

test('common edge cases remain visible in the relevant guide', () => {
  assert.match(JSON.stringify(guideFor('paper')), /khăn giấy đã dùng.*hộp sữa nhiều lớp/u);
  assert.match(JSON.stringify(guideFor('plastic')), /màng bọc và gói nhiều lớp/u);
  assert.match(JSON.stringify(guideFor('glass')), /Cho mảnh vỡ vào hộp cứng/u);
  assert.match(JSON.stringify(guideFor('metal')), /Hỏi nơi nhận trước khi ép/u);
  assert.match(JSON.stringify(guideFor('Electronics')), /không tháo linh kiện hoặc cạy pin/i);
});

test('red alerts only for the four groups with important hazards', () => {
  assert.deepEqual(classes.filter(label => guideFor(label).warning).sort(), ['Electronics', 'glass', 'metal', 'trash']);
  assert.equal(guideFor('glass').warning.title, 'Nếu thủy tinh bị vỡ');
  assert.match(guideFor('glass').warning.detail, /hộp cứng có nắp/u);
  assert.match(guideFor('Electronics').warning.detail, /Không cạy, chọc/u);
});
