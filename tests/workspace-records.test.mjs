import assert from "node:assert/strict";
import test from "node:test";
import { applyRecordChanges, recordChanges } from "../shared/workspace-records.mjs";

const variant = (id) => ({ id, variant: id, ready: false, unit: "Box", rate: "08.2", purchase: "", history: [] });
const initial = { schema: 3, departments: { Samples: ["Boxes"] }, departmentOrder: ["Samples"],
  families: [{ id: "box", name: "Synthetic Box", category: "Boxes", gallery: [], variants: [variant("one"), variant("two")] }],
  customers: [], collections: [], quoteDrafts: [] };

test("narrow rate edits transmit one variant, retain exact fields and round-trip", () => {
  const next = structuredClone(initial);
  next.families[0].variants[1].rate = "10.00";
  const changes = recordChanges(initial, next);
  assert.deepEqual(changes.map(({ kind, id }) => [kind, id]), [["variant", "two"]]);
  assert.deepEqual(applyRecordChanges(initial, changes), next);
  assert.equal(next.families[0].variants[0].rate, "08.2");
});

test("record patches preserve array order and optional sections and reject ambiguous writes", () => {
  const next = structuredClone(initial);
  next.families[0].variants.reverse();
  next.quoteSnapshots = [];
  const changes = recordChanges(initial, next);
  assert.deepEqual(applyRecordChanges(initial, changes), next);
  assert.throws(() => applyRecordChanges(initial, [changes[1]]), /order/);
  assert.throws(() => applyRecordChanges(initial, [changes[0], changes[0]]), /Duplicate/);
  assert.throws(() => applyRecordChanges(initial, [{ ...changes[1], parent: "elsewhere" }]), /original/);
  assert.throws(() => applyRecordChanges(initial, [{ kind: "snapshot", id: "one", remove: true }]), /remove/);
});
