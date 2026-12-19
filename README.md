# Simple Lambda

This project deploys a Java 21 Lambda function through two pipelines:

```text
GitHub → source ZIP in S3 → EventBridge → deployment pipeline → Lambda
```

The S3 upload starts deployment; it does not invoke the function.

## Prerequisites

Install Git, AWS CLI v2, and Node.js 22. Configure AWS credentials with deployment and S3 permissions, including `ListBuckets`. Commit the project before setup.

Create these separately before setting up the GitHub pipeline:

- An IAM user and access key with permission to upload the destination S3 object.
- A Secrets Manager secret in the GitHub pipeline account and region, containing JSON fields `accessKeyId` and `secretAccessKey`.
- An authorized, `AVAILABLE` CodeConnections GitHub connection with access to the repository.

## 1. Set up the deployment pipeline

From the repository root, verify the AWS account and create the infrastructure:

```powershell
aws sts get-caller-identity
powershell.exe -ExecutionPolicy Bypass -File .\deploy.ps1 -Setup
```

Setup creates or reuses `simple-lambda-source-<account>-<region>`, enables versioning and EventBridge notifications, uploads the committed source, and deploys `SimpleLambdaPipelineStack`. Its first execution builds the function and adds the Dev stage. The default region is `us-east-1`; pass `-Region YOUR_REGION` to use another region. Allow time for the bucket's EventBridge setting to take effect.

Use `-Setup` for initial setup only. To upload a later commit manually:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\deploy.ps1
```

Pass the same `-Region` used for setup. The script archives committed files from `infra` and `simple-lambda`.

## 2. Set up the GitHub pipeline

From the repository root, deploy the separate stack with your connection, destination bucket, and secret:

```powershell
cd infra-s3-push
npm.cmd ci
npx.cmd cdk deploy infra-s3-push `
  --parameters GitHubConnectionArn=YOUR_CONNECTION_ARN `
  --parameters SourceBucketName=YOUR_SOURCE_BUCKET `
  --parameters SourceBucketRegion=YOUR_BUCKET_REGION `
  --parameters DestinationCredentialsSecretArn=YOUR_SECRET_ARN
```

The defaults are GitHub owner `SaifuddinMerchant`, repository `simple-lambda-s3-infra-deploy`, and branch `main`. The first execution uploads that branch, so ensure it is ready to deploy. The destination can be in the same account or another AWS partition. The stack is not self-updating; redeploy it after changing `infra-s3-push/app.ts`.

On each push, CodeBuild archives the checked-out commit with `git archive` and uploads it as `releases/source.zip`. Only tracked files are included, subject to Git archive attributes.

## Verify

Check both pipelines in their respective accounts and regions:

```powershell
aws codepipeline get-pipeline-state --name infra-s3-push --region us-east-1
aws codepipeline get-pipeline-state --name SimpleLambdaPipeline --region YOUR_BUCKET_REGION --profile YOUR_DESTINATION_PROFILE
```

After the Dev stage succeeds, invoke the function in the destination account:

```powershell
$log = aws lambda invoke --function-name simple-lambda --region YOUR_BUCKET_REGION --profile YOUR_DESTINATION_PROFILE --log-type Tail --query LogResult --output text "$env:TEMP\simple-lambda-response.txt"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($log))
```

Look for `Simple Lambda - Automated deploy from GitHub` in the logs.

## Cleanup

After executions finish, delete `Dev-Application`, then `SimpleLambdaPipelineStack`. Delete `infra-s3-push` if it is no longer needed. Check retained resources such as artifact buckets and log groups. Empty all versions and delete markers before deleting the source bucket. The connection, secret, and IAM user are managed separately.
