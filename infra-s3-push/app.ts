import {
  App, CfnParameter, Stack,
  aws_codepipeline as codepipeline,
  aws_codepipeline_actions as actions,
  aws_codebuild as codebuild,
  aws_iam as iam,
  aws_secretsmanager as secretsmanager,
} from 'aws-cdk-lib';

const app = new App();
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION;
if (!account || !region) throw new Error('Set AWS account and region before synthesis.');

const stack = new Stack(app, 'infra-s3-push', { env: { account, region } });
const owner = new CfnParameter(stack, 'GitHubOwner', { type: 'String', default: 'SaifuddinMerchant' });
const repo = new CfnParameter(stack, 'GitHubRepository', { type: 'String', default: 'simple-lambda-s3-infra-deploy' });
const branch = new CfnParameter(stack, 'GitHubBranch', { type: 'String', default: 'main' });
const connection = new CfnParameter(stack, 'GitHubConnectionArn', { type: 'String' });
const destinationBucket = new CfnParameter(stack, 'SourceBucketName', { type: 'String' });
const destinationRegion = new CfnParameter(stack, 'SourceBucketRegion', { type: 'String' });
const credentialsSecret = new CfnParameter(stack, 'DestinationCredentialsSecretArn', { type: 'String' });

const secret = secretsmanager.Secret.fromSecretCompleteArn(stack, 'DestinationCredentials', credentialsSecret.valueAsString);
const source = new codepipeline.Artifact('GitHubSource');
const pipeline = new codepipeline.Pipeline(stack, 'Pipeline', {
  pipelineName: 'infra-s3-push',
  pipelineType: codepipeline.PipelineType.V1,
});

pipeline.addStage({ stageName: 'Source', actions: [new actions.CodeStarConnectionsSourceAction({
  actionName: 'GitHub',
  owner: owner.valueAsString,
  repo: repo.valueAsString,
  branch: branch.valueAsString,
  connectionArn: connection.valueAsString,
  triggerOnPush: true,
  codeBuildCloneOutput: true,
  output: source,
})] });

const publish = new codebuild.PipelineProject(stack, 'PublishSource', {
  environment: { buildImage: codebuild.LinuxBuildImage.STANDARD_7_0 },
  environmentVariables: {
    SIMPLE_LAMBDA_SOURCE_S3BUCKET: { value: destinationBucket.valueAsString },
    SOURCE_BUCKET_REGION: { value: destinationRegion.valueAsString },
    DESTINATION_ACCESS_KEY_ID: { value: secret.secretArn + ':accessKeyId', type: codebuild.BuildEnvironmentVariableType.SECRETS_MANAGER },
    DESTINATION_SECRET_ACCESS_KEY: { value: secret.secretArn + ':secretAccessKey', type: codebuild.BuildEnvironmentVariableType.SECRETS_MANAGER },
  },
  buildSpec: codebuild.BuildSpec.fromObject({
    version: '0.2',
    phases: { build: { commands: [
      'git archive --format=zip --output=/tmp/source.zip HEAD',
      'AWS_ACCESS_KEY_ID="$DESTINATION_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$DESTINATION_SECRET_ACCESS_KEY" AWS_SESSION_TOKEN= AWS_DEFAULT_REGION="$SOURCE_BUCKET_REGION" AWS_REGION="$SOURCE_BUCKET_REGION" aws s3api put-object --bucket "$SIMPLE_LAMBDA_SOURCE_S3BUCKET" --key releases/source.zip --body /tmp/source.zip --region "$SOURCE_BUCKET_REGION"',
    ] } },
  }),
});
secret.grantRead(publish);
publish.addToRolePolicy(new iam.PolicyStatement({
  actions: ['codeconnections:UseConnection', 'codestar-connections:UseConnection'],
  resources: [connection.valueAsString],
}));

pipeline.addStage({ stageName: 'Publish', actions: [new actions.CodeBuildAction({
  actionName: 'UploadSource',
  input: source,
  project: publish,
})] });
