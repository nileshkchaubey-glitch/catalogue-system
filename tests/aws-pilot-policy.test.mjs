import test from "node:test";
import assert from "node:assert/strict";
import {pilotPermissionPolicy} from "../scripts/aws-pilot-policy.mjs";
test("dedicated pilot permission document contains only approved actions, regions and model/project resources",()=>{
 const p=pilotPermissionPolicy("123456789012");
 assert.deepEqual(p.Statement.map(s=>s.Action),["freetier:GetAccountPlanState","bedrock:GetModelInvocationLoggingConfiguration","bedrock:InvokeModel"]);
 assert.deepEqual(p.Statement.map(s=>s.Condition.StringEquals["aws:RequestedRegion"]),["us-east-1","ap-south-1","ap-south-1"]);
 assert.deepEqual(p.Statement[2].Resource,["arn:aws:bedrock:ap-south-1::foundation-model/mistral.ministral-3-8b-instruct","arn:aws:bedrock:ap-south-1::foundation-model/qwen.qwen3-vl-235b-a22b","arn:aws:bedrock:ap-south-1:123456789012:project/default"]);
 assert.ok(p.Statement.every(s=>s.Effect==="Allow"&&!Object.hasOwn(s,"Principal")));
 for(const invalid of ["*","123","arn:aws:iam::123456789012:root",null])assert.throws(()=>pilotPermissionPolicy(invalid));
});
