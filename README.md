# Simple Lambda

This standalone Git project deploys one Java 21 function named `simple-lambda` in a Dev stage. The handler ignores both streams, logs `Simple Lambda was invoked` and returns no payload. Invoke it manually. An S3 upload starts deployment and does not invoke the function.

## Windows setup

Install Git, AWS CLI v2, Node.js 22 with npm, and a full JDK 21 or 25 with javac and jar on PATH. Configure an AWS profile with deployment and S3 permissions including ListBuckets. Choose an account and region where the sample resource names are free. Run PowerShell in the extracted folder containing deploy.ps1.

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

Setup builds from the archived commit, creates or reuses the dedicated bucket simple-lambda-source-<account>-<region>, enables versioning, uploads releases/source.zip and deploys SimpleLambdaPipelineStack. Review any CDK approval prompt. The first execution creates the application stack. AWS resources and builds can incur charges.

## Publish subsequent commits

```powershell
.\deploy.ps1
```

For another region, supply the same -Region value to both commands. Only the committed infra and simple-lambda directories are archived. Git ignores untracked files, including new files excluded by .gitignore. Already tracked files are included. The local script runs from the working directory. No Git remote is required.

The script records the Git commit in S3 object metadata. Restrict bucket writes to trusted deployers because the archive controls the pipeline itself. CodePipeline polls the versioned object. CodeBuild compiles the Java class, creates a dependency-free JAR, installs locked CDK packages and synthesizes the stacks. The pipeline updates itself before deploying Dev. Upload success does not imply deployment success.

## Verify after Dev succeeds

```powershell
aws codepipeline get-pipeline-state --name SimpleLambdaPipeline --region us-east-1 --query "stageStates[].[stageName,latestExecution.status]" --output table
$log = aws lambda invoke --function-name simple-lambda --region us-east-1 --log-type Tail --query LogResult --output text "$env:TEMP\simple-lambda-response.txt"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($log))
```

Look for the exact application line among Lambda's platform logs.

## Cleanup

After executions finish, delete Dev-Application and then SimpleLambdaPipelineStack in CloudFormation. Check retained resources, including log groups and artifact buckets. To remove the dedicated source bucket, delete all versions and delete markers first.
