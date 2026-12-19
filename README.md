# Simple Lambda

This standalone Git project deploys one Java 21 function named `simple-lambda` in a Dev stage. The handler ignores both streams, logs `Simple Lambda - Deployed va Code Pipeline and Event Bridge` and returns no payload. Invoke it manually. An S3 upload starts deployment and does not invoke the function.

## Windows setup

Install Git, AWS CLI v2, and Node.js 22 with npm. Configure an AWS profile with deployment and S3 permissions including ListBuckets. Choose an account and region where the sample resource names are free. Run PowerShell in the extracted folder containing deploy.ps1.

If importing the sample into a fresh folder, create the first commit once. Skip this block for an existing committed project.

```powershell
git init
git add .
git commit -m "Add S3 pipeline and Java Lambda"
```

Verify the selected account. First-time setup defaults to us-east-1.

```powershell
aws sts get-caller-identity
.\deploy.ps1 -Setup
```

If the PowerShell execution policy prevents the script from running, use a bypass for this invocation:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\deploy.ps1 -Setup
```

Setup creates or reuses the dedicated bucket simple-lambda-source-<account>-<region>, enables versioning and EventBridge notifications, uploads releases/source.zip and deploys SimpleLambdaPipelineStack from the archived commit. Existing bucket notification settings are preserved. Review any CDK approval prompt. The first pipeline execution builds the Java code and adds the application stage through self-mutation. Allow time for the EventBridge setting to take effect before publishing another commit. AWS resources and builds can incur charges.

For an existing deployment, enable Amazon EventBridge on the source bucket, commit these changes, and publish them with `./deploy.ps1`. The existing CloudTrail-based trigger starts the execution that updates the pipeline and replaces the rule. After it succeeds, publish another commit to verify the direct event trigger before removing any separately configured CloudTrail data event selector. If the existing trigger is unavailable, start `SimpleLambdaPipeline` manually in the CodePipeline console after uploading.

## Publish subsequent commits

```powershell
.\deploy.ps1
```

With an execution-policy bypass for this invocation:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\deploy.ps1
```

For another region, supply the same -Region value to both commands. Only the committed infra and simple-lambda directories are archived. Git ignores untracked files, including new files excluded by .gitignore. Already tracked files are included. The local script runs from the working directory. No Git remote is required.

Restrict bucket writes to trusted deployers because the archive controls the pipeline itself. S3 sends object creation events directly to EventBridge, which starts CodePipeline for the source archive. CodeBuild compiles the Java class, creates a dependency-free JAR, installs locked CDK packages and synthesizes the stacks. The pipeline updates itself before deploying Dev. Upload success does not imply deployment success; check the pipeline execution after each upload.

## GitHub-to-S3 pipeline

The separate `infra-s3-push` stack watches a GitHub branch and uploads its source artifact to an AWS China S3 bucket as `releases/source.zip`. An S3-triggered pipeline in the China account can then build and deploy it. The repository must contain `infra` and `simple-lambda` at its root. The first pipeline execution also publishes the selected branch, so ensure it is ready for deployment. GitHub branch writers can deploy code through this pipeline.

Create an AWS CodeConnections GitHub connection in the pipeline account and region, and complete its GitHub App authorization in the AWS console. The connection must be `AVAILABLE` and have access to the repository. Copy its ARN. The destination bucket and its S3-triggered pipeline must already be set up in China.

Create an IAM user in the China account with programmatic credentials and an identity policy allowing `s3:PutObject` on `arn:aws-cn:s3:::YOUR_CHINA_BUCKET/releases/source.zip`. Additional permissions or KMS key access may be required by the bucket's policy or encryption configuration. Store the access key in a Secrets Manager secret in the pipeline's commercial account and region, as JSON with fields `accessKeyId` and `secretAccessKey`. Supply the secret's complete ARN below. CodePipeline provides a full Git clone to CodeBuild, which uses `git archive` to ZIP the checked-out commit and uploads it using the destination credentials. Git archive includes tracked files subject to Git archive attributes; it excludes the `.git` directory and untracked files. Protect and rotate the key; anyone able to change this pipeline or its build can potentially use those credentials. The deployment identity needs permission to create the resources and pass the connection; if the secret uses a customer-managed KMS key, grant the CodeBuild role decrypt permission through its key policy.

From PowerShell, replace the placeholders with your connection ARN, destination bucket and region, and commercial-account secret ARN. The owner defaults to `SaifuddinMerchant`, the repository to `simple-lambda-s3-infra-deploy`, and the branch to `main`; override the corresponding CloudFormation parameters if needed.

```powershell
cd infra-s3-push
npm ci
npx cdk deploy infra-s3-push `
  --parameters GitHubConnectionArn=YOUR_CONNECTION_ARN `
  --parameters SourceBucketName=YOUR_SOURCE_BUCKET `
  --parameters SourceBucketRegion=cn-north-1 `
  --parameters DestinationCredentialsSecretArn=YOUR_SECRET_ARN
```

The stack is deployed separately and is not self-updating; redeploy it after changing `infra-s3-push/app.ts`. CodePipeline source artifacts include the repository contents, unlike `deploy.ps1`, which archives only `infra` and `simple-lambda`. Check the pipeline executions in their respective accounts and regions, for example:

```powershell
aws codepipeline get-pipeline-state --name infra-s3-push --region us-east-1
aws codepipeline get-pipeline-state --name SimpleLambdaPipeline --region cn-north-1 --profile YOUR_CHINA_PROFILE
```

## Verify after Dev succeeds

```powershell
aws codepipeline get-pipeline-state --name SimpleLambdaPipeline --region us-east-1 --query "stageStates[].[stageName,latestExecution.status]" --output table
$log = aws lambda invoke --function-name simple-lambda --region us-east-1 --log-type Tail --query LogResult --output text "$env:TEMP\simple-lambda-response.txt"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($log))
```

Look for the exact application line among Lambda's platform logs.

## Cleanup

After executions finish, delete Dev-Application and then SimpleLambdaPipelineStack in CloudFormation. Check retained resources, including log groups and artifact buckets. To remove the dedicated source bucket, delete all versions and delete markers first.
