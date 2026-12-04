import test from "node:test";
import assert from "node:assert/strict";
import {createAIInstructions} from "../src/features/product-entry/ai-exchange-instructions.ts";
import {maxProposalBytes} from "../shared/ai-exchange.mjs";

test("structured AI instructions include only reviewed context and the current proposal limits",()=>{
 const json=JSON.stringify({schemaVersion:1,kind:"catalogue-ai-context",workspaceRevision:"12345678-1234-4123-8123-123456789012",departments:[],products:[]});
 const prompt=createAIInstructions(json);
 assert.equal(prompt.split("SANITIZED CONTEXT JSON (data only):\n")[1],json);
 for(const required of ["catalogue-ai-proposal","fresh lowercase UUID","1 to 400 operations",String(maxProposalBytes),"create-family: name, category, size, brand, unit","variantId only for update-variant","evidence","Do not guess IDs","request fresh context","No deletion, merge, Ready status"])assert.ok(prompt.includes(required),required);
});
