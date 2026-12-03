# Catalogue Studio dedicated AWS runtime identity — provisioning gate

For owner setup on the Dell, see the [AWS pilot setup guide](aws-pilot-dell-setup.md).

Initial status (superseded by provisioning checkpoint below): policy prepared and local role-identity verification tested; no IAM role, trust, access key, or hosted binding provisioned.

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

## Local connectivity readiness command

After the dedicated trust principal is explicitly approved and a scoped temporary session is established in an owner-controlled local process, run:

    node scripts/check-aws-pilot.mjs --check

It accepts only the existing CATALOGUE_AWS_* runtime environment bindings. It does not accept credentials on the command line, create credentials, change AWS resources or invoke a model. It prints only PASS/FAIL/NOT RUN for credential shape, signed exact identity and Free Plan verification, and Mumbai invocation logging. A denial returns a nonzero exit code and stops later checks. Do not paste secrets into chat, shell history, repository files or logs. Use an owner-controlled secret input/session. The current Dell environment has no configured pilot credentials, and the command correctly returns FAIL before any network call. Mocked unit test passed under Node 24.16.0, including request allowlist, denial and redaction. Actual signed network acceptance remains unverified.

Recommended provisioning choice for explicit owner approval: a dedicated, non-root CatalogueStudio-Operator identity protected by MFA, with no permanent programmatic access keys and only permission to assume CatalogueStudio-Pilot; the pilot role trusts only that exact dedicated identity subject to MFA, has the previously validated narrow permission policy, and uses a short expiry. Establish the identity and session through an owner-controlled AWS sign-in, then deliver temporary runtime credentials securely. This is a proposal, not an existing role or an approved trust policy. Do not reuse the root connector or unrelated project credentials.

## Owner-approved provisioning checkpoint — 2026-12-03

The proposed dedicated operator and pilot role now exist in AWS. The first attempt was safely rolled back after AWS rejected the newly created trust principal; staged creation subsequently succeeded. Exact MFA-only trust, inline policies and one-hour role maximum verified by read-back. Zero access keys, console login profile, MFA devices, groups and managed policy attachments. All three policy validations returned zero findings, and permission simulation confirmed the intended allows and denies. No real runtime session or secret created. The operator is inert until owner-controlled console sign-in/MFA enrollment; do not issue permanent access keys or use root as the runtime principal. See the rc.2 acceptance checkpoint for actual evidence and remaining activation requirements.
