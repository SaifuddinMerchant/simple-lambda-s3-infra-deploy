import { App, Stack, Stage, pipelines, aws_lambda as lambda,
  aws_codebuild as build, aws_codepipeline_actions as actions, aws_s3 as s3 } from 'aws-cdk-lib';
import { join } from 'node:path';

const app = new App();
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION;
if (!account || !region) throw new Error('Set AWS account and region before synthesis.');
const env = { account, region };
const stack = new Stack(app, 'SimpleLambdaPipelineStack', { env });
const bucket = s3.Bucket.fromBucketName(stack, 'SourceBucket',
  `simple-lambda-source-${account}-${region}`);
const source = pipelines.CodePipelineSource.s3(bucket, 'releases/source.zip', {
  trigger: actions.S3Trigger.EVENTS
});

const pipeline = new pipelines.CodePipeline(stack, 'Pipeline', {
  pipelineName: 'SimpleLambdaPipeline',
  selfMutation: true,
  synth: new pipelines.CodeBuildStep('Synth', {
    input: source,
    buildEnvironment: { buildImage: build.LinuxBuildImage.STANDARD_7_0 },
    partialBuildSpec: build.BuildSpec.fromObject({
      phases: { install: { 'runtime-versions': { java: 'corretto21', nodejs: '22' } } }
    }),
    commands: [
      'mkdir -p build/classes',
      'javac --release 21 -d build/classes simple-lambda/src/main/java/example/Handler.java',
      'jar --create --file build/simple-lambda.jar -C build/classes .',
      'cd infra',
      'npm ci',
      'npx cdk synth'
    ],
    primaryOutputDirectory: 'infra/cdk.out'
  })
});

if (!app.node.tryGetContext('initialSetup')) {
const stage = new Stage(stack, 'Dev', { env });
const workload = new Stack(stage, 'Application');
new lambda.Function(workload, 'SimpleLambda', {
  functionName: 'simple-lambda',
  runtime: lambda.Runtime.JAVA_21,
  handler: 'example.Handler::handleRequest',
  code: lambda.Code.fromAsset(join(__dirname, '../build/simple-lambda.jar')),
  memorySize: 512
});
pipeline.addStage(stage);
}
