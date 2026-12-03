import {BEDROCK_MODELS} from "../server/bedrock-extraction.mjs";

// Generate permission documents only. Never provision identities or issue keys.
export function pilotPermissionPolicy(accountId){
 if(typeof accountId!=="string"||!/^\d{12}$/.test(accountId))throw Error("An exact AWS account ID is required.");
 const region=r=>({StringEquals:{"aws:RequestedRegion":r}});
 return {Version:"2012-10-17",Statement:[
  {Sid:"ReadFreePlan",Effect:"Allow",Action:"freetier:GetAccountPlanState",Resource:"*",Condition:region("us-east-1")},
  {Sid:"ReadInvocationLogging",Effect:"Allow",Action:"bedrock:GetModelInvocationLoggingConfiguration",Resource:"*",Condition:region("ap-south-1")},
  {Sid:"ApprovedModelInference",Effect:"Allow",Action:"bedrock:InvokeModel",Resource:[
   ...Object.values(BEDROCK_MODELS).map(m=>"arn:aws:bedrock:ap-south-1::foundation-model/"+m.id),
   "arn:aws:bedrock:ap-south-1:"+accountId+":project/default"
  ],Condition:region("ap-south-1")}
 ]};
}
