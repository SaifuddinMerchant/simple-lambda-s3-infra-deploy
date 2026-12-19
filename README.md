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

## Verify after Dev succeeds

```powershell
aws codepipeline get-pipeline-state --name SimpleLambdaPipeline --region us-east-1 --query "stageStates[].[stageName,latestExecution.status]" --output table
$log = aws lambda invoke --function-name simple-lambda --region us-east-1 --log-type Tail --query LogResult --output text "$env:TEMP\simple-lambda-response.txt"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($log))
```

Look for the exact application line among Lambda's platform logs.

## Cleanup

After executions finish, delete Dev-Application and then SimpleLambdaPipelineStack in CloudFormation. Check retained resources, including log groups and artifact buckets. To remove the dedicated source bucket, delete all versions and delete markers first.
