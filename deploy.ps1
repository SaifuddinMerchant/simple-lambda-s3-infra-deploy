[CmdletBinding()]
param(
    [switch]$Setup,
    [string]$Region = 'us-east-1'
)
$ErrorActionPreference = 'Stop'
function Assert-Success([string]$Operation) {
    if ($LASTEXITCODE -ne 0) { throw "$Operation failed (exit $LASTEXITCODE)." }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
$zip = Join-Path $work 'source.zip'
$src = Join-Path $work 'source'
$previousRegion = $env:AWS_REGION
$previousDefault = $env:AWS_DEFAULT_REGION
Push-Location $PSScriptRoot
try {
    $env:AWS_REGION = $Region
    $env:AWS_DEFAULT_REGION = $Region
    $commit = git rev-parse --verify HEAD
    Assert-Success 'Read Git commit'
    New-Item -ItemType Directory -Path $work | Out-Null
    git archive --format=zip "--output=$zip" $commit -- infra simple-lambda
    Assert-Success 'Archive committed sources'
    $account = aws sts get-caller-identity --query Account --output text
    Assert-Success 'Identify AWS account'
    $bucket = "simple-lambda-source-$account-$Region"
    Write-Host "Commit $commit -> s3://$bucket/releases/source.zip"

    if ($Setup) {
        Expand-Archive -LiteralPath $zip -DestinationPath $src
        Set-Location $src
        New-Item -ItemType Directory -Path build/classes -Force | Out-Null
        javac --release 21 -d build/classes simple-lambda/src/main/java/example/Handler.java
        Assert-Success 'Compile Java'
        jar --create --file build/simple-lambda.jar -C build/classes .
        Assert-Success 'Package Lambda'
        Set-Location infra
        npm.cmd ci
        Assert-Success 'Install CDK dependencies'
        $existing = aws s3api list-buckets --query "Buckets[?Name=='$bucket'].Name" --output text
        Assert-Success 'Check source bucket'
        if (!$existing) {
            aws s3 mb "s3://$bucket" --region $Region
            Assert-Success 'Create source bucket'
        }
        aws s3api put-bucket-versioning --bucket $bucket --versioning-configuration Status=Enabled
        Assert-Success 'Enable source versioning'
    }

    aws s3api put-object --bucket $bucket --key releases/source.zip --body $zip --metadata "commit=$commit" --expected-bucket-owner $account
    Assert-Success 'Upload source'
    if ($Setup) {
        npx.cmd cdk deploy SimpleLambdaPipelineStack
        Assert-Success 'Create pipeline'
    }
    Write-Host 'Upload complete. Follow SimpleLambdaPipeline in AWS CodePipeline.'
} finally {
    Pop-Location
    $env:AWS_REGION = $previousRegion
    $env:AWS_DEFAULT_REGION = $previousDefault
    if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
