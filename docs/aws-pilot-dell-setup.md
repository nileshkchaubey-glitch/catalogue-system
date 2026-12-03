# Optional AWS pilot setup on the Dell

Catalogue Studio works with cloud AI disabled. These steps prepare a 15-minute MFA-backed `CatalogueStudio-Pilot` session and run the read-only readiness check. They require the existing AWS account, an authorized non-root IAM administrator, and a phone authenticator. Keep passwords, MFA codes, and session credentials in your own browser and PowerShell window.

## 1. Set up the existing operator in AWS

1. As the authorized IAM administrator, open **IAM → Users → CatalogueStudio-Operator → Security credentials**. Under **Multi-factor authentication**, assign an **Authenticator app** using your phone. Keep the MFA device ARN handy. [AWS MFA setup](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_mfa_enable_virtual.html)
2. On the same page, use **Enable console access** and set a password you control privately. Follow your account password policy. The operator currently lacks self-service password permissions, so have the administrator handle any required reset. [AWS console access setup](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_passwords_admin-change-user.html)
3. For the setup window, have the administrator attach `SignInLocalDevelopmentAccess` to **CatalogueStudio-Operator** only. This AWS policy allows CLI sign-in to exchange the console login for temporary credentials. Keep the existing MFA-only role trust and role permissions in place. [AWS CLI sign-in requirements](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html) · [AWS sign-in policy](https://docs.aws.amazon.com/aws-managed-policy/latest/reference/SignInLocalDevelopmentAccess.html)
4. Get the existing role ARN and unique `RoleId` from the provisioning record or an authorized non-root administrator. The administrator can use `aws iam get-role --role-name CatalogueStudio-Pilot --query 'Role.[Arn,RoleId]' --output text --profile ADMIN_PROFILE` in their own approved CLI session, using their actual admin profile name. The operator will not need IAM read permissions. [Get role details](https://docs.aws.amazon.com/cli/latest/reference/iam/get-role.html)

## 2. Sign in on the Dell

Use the latest official AWS CLI for Windows, version 2.43.0 or later for memory-only role credentials. Open a fresh PowerShell window as your regular Windows user with terminal recording and AWS CLI debug output off. Use Node.js 24 LTS for the Catalogue Studio check. [AWS CLI installation](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) · [AWS CLI credential cache options](https://docs.aws.amazon.com/cli/latest/topic/config-vars.html)

```powershell
aws --version
aws configure set cli_history disabled --profile catalogue-studio-operator
aws login --profile catalogue-studio-operator
```

In the browser, choose the IAM user **CatalogueStudio-Operator** in the intended account and complete MFA. Use a new profile if `catalogue-studio-operator` is already used for a different purpose. Use that new name consistently in the commands below. [AWS browser sign-in for the CLI](https://docs.aws.amazon.com/cli/latest/reference/login/)

## 3. Run the readiness check

In the same private PowerShell window, paste this block. Provide the role ARN, RoleId, and MFA device ARN when prompted. The CLI asks for a fresh MFA code when assuming the role. The block collects the session in memory, runs the check, and clears the session variables. [AWS CLI role setup](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-role.html) · [AWS credential export formats](https://docs.aws.amazon.com/cli/latest/reference/configure/export-credentials.html)

```powershell
& {
  Set-Location -LiteralPath 'C:\dev\Catalogue-Studio\06-Archived-Worktrees\Release-Baseline-v0.2.1' -ErrorAction Stop
  $operatorProfile = 'catalogue-studio-operator'
  $pilotProfile = 'catalogue-studio-pilot'
  $roleArn = Read-Host 'CatalogueStudio-Pilot role ARN'
  $roleId = Read-Host 'CatalogueStudio-Pilot unique RoleId'
  $mfaArn = Read-Host 'Operator authenticator device ARN'
  if ($roleArn -cnotmatch '^arn:aws:iam::\d{12}:role/CatalogueStudio-Pilot$' -or $roleId -cnotmatch '^AROA[A-Z0-9]{12,28}$') {
    throw 'Check the exact role ARN and RoleId with your administrator.'
  }
  $account = ($roleArn -split ':')[4]
  if ($mfaArn -cnotmatch "^arn:aws:iam::${account}:mfa/.+$") {
    throw 'Use the operator MFA device from the same account.'
  }

  $arn = aws sts get-caller-identity --profile $operatorProfile --region ap-south-1 --query Arn --output text --no-cli-pager
  if ($LASTEXITCODE -or $arn -cne "arn:aws:iam::${account}:user/CatalogueStudio-Operator") {
    throw 'Select the dedicated operator in the authorizing AWS account.'
  }

  $settings = [ordered]@{
    source_profile = $operatorProfile
    role_arn = $roleArn
    mfa_serial = $mfaArn
    role_session_name = 'catalogue-dell-pilot'
    duration_seconds = '900'
    credential_cache = 'memory'
    cli_history = 'disabled'
    region = 'ap-south-1'
  }
  foreach ($setting in $settings.GetEnumerator()) {
    aws configure set $setting.Key $setting.Value --profile $pilotProfile
    if ($LASTEXITCODE) { throw 'Could not configure the dedicated pilot profile.' }
  }

  $bindings = [ordered]@{
    CATALOGUE_AWS_ACCOUNT_ID = $account
    CATALOGUE_AWS_ROLE_NAME = 'CatalogueStudio-Pilot'
    CATALOGUE_AWS_ROLE_ID = $roleId
    CATALOGUE_AWS_ACCESS_KEY_ID = $null
    CATALOGUE_AWS_SECRET_ACCESS_KEY = $null
    CATALOGUE_AWS_SESSION_TOKEN = $null
    CATALOGUE_AWS_CREDENTIAL_EXPIRY = $null
  }
  foreach ($name in $bindings.Keys) {
    if (Test-Path -LiteralPath "Env:$name") { throw 'Start in a shell with no existing Catalogue Studio AWS session.' }
  }
  try {
    $output = aws configure export-credentials --profile $pilotProfile --format process --no-cli-pager
    if ($LASTEXITCODE) { throw 'The MFA-backed pilot session could not be obtained.' }
    $session = $output | ConvertFrom-Json -ErrorAction Stop
    $bindings.CATALOGUE_AWS_ACCESS_KEY_ID = $session.AccessKeyId
    $bindings.CATALOGUE_AWS_SECRET_ACCESS_KEY = $session.SecretAccessKey
    $bindings.CATALOGUE_AWS_SESSION_TOKEN = $session.SessionToken
    $bindings.CATALOGUE_AWS_CREDENTIAL_EXPIRY = ([DateTimeOffset]$session.Expiration).ToString('o')
    foreach ($name in $bindings.Keys) { [Environment]::SetEnvironmentVariable($name, $bindings[$name], 'Process') }
    node scripts/check-aws-pilot.mjs --check
    if ($LASTEXITCODE) { throw 'Readiness failed. Leave cloud AI disabled.' }
  } finally {
    foreach ($name in $bindings.Keys) { Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue }
    $session = $null
    $output = $null
    $bindings.Clear()
  }
}
```

## 4. Close the setup window

The expected output has `PASS` for credentials, signed role identity and Free Plan, and Bedrock invocation logging, with `ready: true`. Keep only those statuses as evidence. Then run `aws logout --profile catalogue-studio-operator` and have the administrator remove the temporary `SignInLocalDevelopmentAccess` attachment from the operator. If you chose a different operator profile, use that name for logout. [AWS CLI logout](https://docs.aws.amazon.com/cli/latest/reference/logout/)

Resolve any denied login, role mismatch, billing check, or logging check with the administrator while keeping the MFA trust intact. The readiness check neither invokes Bedrock nor changes Cloudflare. Production quota integration and synthetic pilot acceptance remain required before external inference is enabled. No EC2 instance is needed for these steps.

The PowerShell example was checked on the Dell with simulated AWS responses, including rejection of a wrong caller and cleanup after success and failure. A signed AWS session still needs owner verification.
