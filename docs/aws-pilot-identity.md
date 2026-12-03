# Catalogue Studio dedicated AWS runtime identity — provisioning gate

Status: policy prepared and local role-identity verification tested; no IAM role, trust, access key, or hosted binding provisioned.

The authorized account inventory returned a root connector identity, one existing Bedrock API-key user and unrelated service/QA roles, with no Catalogue Studio runtime role or existing OIDC provider. Root credentials, the existing key user, and other projects' roles must not be reused. Do not assume a trust principal. A dedicated workload identity or separately approved non-root provisioning principal is required before creating a trust relationship; no account-wide root principal or wildcard trust. No permanent keys.

Generate the candidate permission policy using the exported pilotPermissionPolicy(accountId) in scripts/aws-pilot-policy.mjs. The document contains the Free Tier read in us-east-1, logging configuration read in ap-south-1, and native InvokeModel restricted to the two allowlisted Mumbai model ARNs plus the exact account's default project ARN. The two read actions do not support resource scoping. STS GetCallerIdentity needs no explicit permission. Do not attach unrelated policies, including IAM/EC2/S3 access. This is a candidate policy, not proof of effective IAM permissions; inspect attached policies, permission boundaries and applicable SCPs, and verify actual authorization with the scoped role. A permissions policy is not a trust policy.

Role naming: CatalogueStudio-Pilot (or another explicitly dedicated CatalogueStudio- prefix name). Operator records AWS account ID, RoleName, and immutable RoleId from IAM GetRole. Pass CATALOGUE_AWS_ROLE_NAME and CATALOGUE_AWS_ROLE_ID as server-only runtime configuration along with existing account and short-lived STS credential bindings. Keep credentials out of source, logs, chat and browser. Runtime now verifies signed regional STS GetCallerIdentity before each Free Plan check (before quota reservation and again before inference); exact account, role name and RoleId/session must match. Root/federated-user/wrong or recreated role, missing pin, malformed response, or expired credentials fail closed.

Next acceptance: separately approve the exact trust principal, provision least privilege role, obtain expiring credentials using an owner-controlled secure delivery path, test application-signed identity/plan/logging reads, then one approved synthetic request with the existing durable quota and consent. Never return secrets in tool output or copy root connector credentials. Do not enable real-source transmission or hosted quota yet.

Official references:
- https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html
- https://docs.aws.amazon.com/service-authorization/latest/reference/list_freetier.html
- https://docs.aws.amazon.com/service-authorization/latest/reference/list_bedrock.html
- https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_InvokeModel.html
- https://docs.aws.amazon.com/bedrock/latest/userguide/projects.html
