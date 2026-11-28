import { performance } from "node:perf_hooks";
import { applyRecordChanges, recordChanges } from "../shared/workspace-records.mjs";

const sizes = [100, 1000, 5000];
for (const size of sizes) {
  const families = Array.from({ length: size / 5 }, (_, product) => ({ id: `p-${product}`, name: `Synthetic Item ${product}`,
    category: "Samples", photo: "", gallery: [], collections: [], variants: Array.from({ length: 5 }, (_, item) => ({
      id: `v-${product}-${item}`, variant: `Size ${item}`, unit: "Pack", ready: false, rate: "8.10",
      purchase: "4.20", overridePhoto: "", history: [{ at: "2026-11-29T00:00:00.000Z", rate: "8.10" }],
    })) }));
  const before = { schema: 3, departments: { Samples: ["Samples"] }, families, collections: [], customers: [] };
  const after = structuredClone(before);
  after.families[0].variants[0].rate = "9.25";
  after.families[0].variants[0].history.push({ at: "2026-11-30T00:00:00.000Z", rate: "9.25" });
  const times = [];
  let changes;
  for (let attempt = 0; attempt < 21; attempt++) {
    const start = performance.now();
    changes = recordChanges(before, after);
    applyRecordChanges(before, changes);
    if (attempt) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(`${size} variants | workspace ${Buffer.byteLength(JSON.stringify(before))} bytes | single-variant PATCH ${Buffer.byteLength(JSON.stringify({ changes }))} bytes | diff + apply median ${times[times.length / 2].toFixed(2)} ms`);
}
