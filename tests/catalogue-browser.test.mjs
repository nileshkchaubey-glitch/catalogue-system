import test from "node:test";
import assert from "node:assert/strict";
import { needsRate, hasIssue, catalogueView, collectionTiles, productPhoto, productReadiness, rateSummary } from "../src/features/catalogue-browser/view.mjs";
const fixture = {
  "departments": {
    "Packaging": [
      "Trays",
      "Cups"
    ],
    "Cleaning": [
      "Mops"
    ]
  },
  "collections": [
    "Restaurant",
    "Empty"
  ],
  "families": [
    {
      "id": "a",
      "name": "Tray 10",
      "category": "Trays",
      "photo": "main-a",
      "collections": [
        "Restaurant"
      ],
      "variants": [
        {
          "variant": "Large",
          "unit": "Piece",
          "rate": "10.00",
          "ready": true,
          "sku": "TR10"
        },
        {
          "variant": "Small",
          "unit": "Piece",
          "rate": "2.50",
          "ready": false
        }
      ]
    },
    {
      "id": "b",
      "name": "Tray 2",
      "category": "Trays",
      "photo": "",
      "collections": [
        "Restaurant"
      ],
      "variants": [
        {
          "variant": "Medium",
          "unit": "Pack",
          "rate": "12.00",
          "ready": true,
          "overridePhoto": "variant-b"
        },
        {
          "variant": "Small",
          "unit": "Piece",
          "rate": "",
          "ready": true
        }
      ]
    },
    {
      "id": "c",
      "name": "Mop",
      "category": "Mops",
      "photo": "",
      "collections": [],
      "variants": [
        {
          "variant": "Wide",
          "unit": "Piece",
          "rate": "",
          "ready": false
        }
      ]
    }
  ]
};
const ids = rows => rows.map(x => x.id);
test("catalogue default sorting, combined filters and literal same-variant search", () => {
  assert.deepEqual(ids(catalogueView(fixture)), ["c","b","a"]);
  assert.deepEqual(ids(catalogueView(fixture,{department:"Packaging",category:"Trays",collection:"Restaurant",query:"tray large"})), ["a"]);
  assert.deepEqual(ids(catalogueView(fixture,{query:"large small"})), []);
  assert.deepEqual(ids(catalogueView(fixture,{readiness:"partial"})), ["a"]);
  assert.deepEqual(ids(catalogueView(fixture,{collection:"Full catalog"})), ["c","b","a"]);
  assert.deepEqual(ids(catalogueView(fixture,{sort:"name-desc"})), ["a","b","c"]);
  assert.deepEqual(ids(catalogueView(fixture,{department:"missing"})), []);
  assert.deepEqual(fixture.families.map(f => f.id), ["a","b","c"]);
});
test("readiness, unit-specific rates, missing values and real collection photos", () => {
  assert.deepEqual(fixture.families.map(productReadiness), ["partial","ready","draft"]);
  assert.deepEqual(rateSummary(fixture.families[0]), {ranges:[{unit:"Piece",low:"2.50",high:"10.00"}],missing:0});
  assert.deepEqual(rateSummary(fixture.families[1]), {ranges:[{unit:"Pack",low:"12.00",high:"12.00"}],missing:1});
  assert.equal(productPhoto(fixture.families[1]), "variant-b");
  assert.deepEqual(collectionTiles(fixture), [{name:"Restaurant",count:2,ready:3,photo:"main-a"},{name:"Empty",count:0,ready:0,photo:""}]);
});

test("brand filters use only that brand for issues and readiness and keep the full record for edits", () => {
  const family = {...fixture.families[0], variants: [
    {...fixture.families[0].variants[0], brand:"First"},
    {...fixture.families[0].variants[1], brand:"Second",rate:""},
  ]};
  const view = filters => catalogueView({...fixture,families:[family]}, filters);
  assert.deepEqual(view({brand:"brand:first",issue:"missing-rate"}), []);
  assert.deepEqual(view({brand:"brand:first",issue:"draft"}), []);
  assert.equal(view({brand:"brand:first",readiness:"ready"})[0], family);
  assert.equal(view({brand:"brand:second",issue:"missing-rate"})[0], family);
  assert.equal(view({readiness:"partial"})[0], family);
});

test("Ask for quote is an explicit decision, not a missing selling rate", () => {
  const quoted = {rate:"",askForQuote:true};
  const family = {variants:[quoted]};
  assert.equal(needsRate(quoted),false);
  assert.equal(hasIssue(family,"missing-rate"),false);
  assert.deepEqual(rateSummary(family),{ranges:[],missing:0});
  assert.equal(rateSummary(family,"mrp").missing,1);
  family.variants.push({rate:""});
  assert.equal(hasIssue(family,"missing-rate"),true);
  assert.equal(rateSummary(family).missing,1);
});
