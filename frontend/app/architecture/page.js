const FLOWS = [
  {
    title: 'Upload & processing',
    color: 'amber',
    nodes: [
      ['Browser', 'captures poster frame'],
      ['API Gateway', 'POST /uploads'],
      ['Lambda', 'presigned URLs'],
      ['S3', 'direct PUT'],
      ['SQS', '+ DLQ, partial batch'],
      ['Lambda', 'starts execution'],
      ['Step Functions', 'validate → AI → publish'],
      ['EventBridge', 'VideoPublished'],
      ['SNS', 'fan-out'],
      ['Lambda → SES', '"new release" email'],
    ],
  },
  {
    title: 'Playback analytics',
    color: 'coral',
    nodes: [
      ['Video player', 'play / progress / complete'],
      ['API Gateway', 'POST /events'],
      ['Lambda', 'PutRecords'],
      ['Kinesis Data Streams', 'partitioned by video'],
      ['Lambda consumer', 'views + resume position'],
      ['DynamoDB', 'counters, TTL'],
    ],
    branch: [['Kinesis Firehose', 'GZIP batches'], ['S3 data lake', 'raw/playback/ → Glacier']],
  },
  {
    title: 'Catalog & discovery',
    color: 'violet',
    nodes: [
      ['Browser', 'home, search'],
      ['API Gateway', 'GET /catalog, POST /search'],
      ['Lambda', 'rows, presigned GET'],
      ['DynamoDB', 'single table, sparse GSI'],
      ['OpenRouter', 'LLM ranking (Claude by default)'],
    ],
    branch: [['EventBridge schedule', 'rate(5 min)'], ['Lambda', 'trending score'], ['DynamoDB Streams', '→ catalog stats']],
  },
];

const PLATFORM = [
  ['CloudFormation / SAM', 'all infra as code, one template'],
  ['IAM', 'least-privilege role per function'],
  ['Secrets Manager + KMS', 'OpenRouter key, customer-managed key'],
  ['SSM Parameter Store', 'model id, upload limits'],
  ['CloudWatch', 'logs, alarms, dashboard, EMF metrics'],
  ['X-Ray', 'tracing on API, Lambda, Step Functions'],
  ['S3 static website', 'hosts this frontend'],
  ['LocalStack', 'the whole cloud on your laptop'],
];

export const metadata = { title: 'Architecture · StreamVault' };

export default function Architecture() {
  return (
    <div className="page arch">
      <p className="eyebrow">Under the hood</p>
      <h1 className="page__title">Serverless, end to end</h1>
      <p className="arch__lead">
        No servers and no containers to manage: every request is handled by an AWS-managed service.
        The same CloudFormation template deploys to LocalStack on a laptop and to a real AWS account.
      </p>

      {FLOWS.map((flow) => (
        <section key={flow.title} className={`flow flow--${flow.color}`}>
          <h2>{flow.title}</h2>
          <div className="flow__lane">
            {flow.nodes.map(([name, note], i) => (
              <div key={i} className="flow__node"><b>{name}</b><span>{note}</span></div>
            ))}
          </div>
          {flow.branch && (
            <div className="flow__lane flow__lane--branch">
              {flow.branch.map(([name, note], i) => (
                <div key={i} className="flow__node"><b>{name}</b><span>{note}</span></div>
              ))}
            </div>
          )}
        </section>
      ))}

      <section className="platform">
        <h2>Platform services</h2>
        <div className="platform__grid">
          {PLATFORM.map(([name, note]) => (
            <div key={name} className="platform__item"><b>{name}</b><span>{note}</span></div>
          ))}
        </div>
      </section>
    </div>
  );
}
