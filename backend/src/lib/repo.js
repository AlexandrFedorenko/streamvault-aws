// Single-table DynamoDB access layer.
//
//  PK                 SK                 entity
//  VIDEO#<id>         META               video (GSI1PK=PUBLISHED, GSI1SK=publishedAt once ready)
//  PROFILE#<pid>      PROGRESS#<vid>     continue-watching position
//  PROFILE#<pid>      LIST#<vid>         "My List" entry
//  STATS              TRENDING           trending row (scheduled job)
//  STATS              CATALOG            counts per genre (DynamoDB Streams)
import { GetCommand, PutCommand, QueryCommand, UpdateCommand, DeleteCommand, BatchGetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE } from './aws.js';

const videoKey = (id) => ({ PK: `VIDEO#${id}`, SK: 'META' });

export async function createVideo(video) {
  await ddb.send(new PutCommand({
    TableName: TABLE,
    Item: { ...videoKey(video.id), type: 'VIDEO', ...video },
    ConditionExpression: 'attribute_not_exists(PK)',
  }));
}

export async function getVideo(id) {
  const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: videoKey(id) }));
  return res.Item ? clean(res.Item) : null;
}

export async function getVideos(ids) {
  if (!ids.length) return [];
  const unique = [...new Set(ids)].slice(0, 100);
  const res = await ddb.send(new BatchGetCommand({
    RequestItems: { [TABLE]: { Keys: unique.map(videoKey) } },
  }));
  const byId = new Map((res.Responses?.[TABLE] || []).map((v) => [v.id, clean(v)]));
  return unique.map((id) => byId.get(id)).filter(Boolean);
}

export async function updateVideo(id, fields) {
  const names = {};
  const values = {};
  const sets = Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v], i) => {
    names[`#f${i}`] = k;
    values[`:v${i}`] = v;
    return `#f${i} = :v${i}`;
  });
  await ddb.send(new UpdateCommand({
    TableName: TABLE,
    Key: videoKey(id),
    UpdateExpression: `SET ${sets.join(', ')}`,
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
  }));
}

export async function incrementViews(id, by = 1) {
  await ddb.send(new UpdateCommand({
    TableName: TABLE,
    Key: videoKey(id),
    UpdateExpression: 'ADD #views :n',
    ConditionExpression: 'attribute_exists(PK)',
    ExpressionAttributeNames: { '#views': 'views' },
    ExpressionAttributeValues: { ':n': by },
  })).catch((err) => {
    if (err.name !== 'ConditionalCheckFailedException') throw err;
  });
}

/** Published videos, newest first (sparse GSI). */
export async function listPublished(limit = 200) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const res = await ddb.send(new QueryCommand({
      TableName: TABLE,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: { ':pk': 'PUBLISHED' },
      ScanIndexForward: false,
      ExclusiveStartKey,
    }));
    items.push(...res.Items.map(clean));
    ExclusiveStartKey = res.LastEvaluatedKey;
  } while (ExclusiveStartKey && items.length < limit);
  return items.slice(0, limit);
}

export async function profileItems(pid, prefix) {
  const res = await ddb.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
    ExpressionAttributeValues: { ':pk': `PROFILE#${pid}`, ':sk': prefix },
  }));
  return res.Items;
}

export async function saveProgress(pid, videoId, position, duration) {
  await ddb.send(new PutCommand({
    TableName: TABLE,
    Item: {
      PK: `PROFILE#${pid}`, SK: `PROGRESS#${videoId}`, videoId,
      position, duration, updatedAt: new Date().toISOString(),
      expiresAt: Math.floor(Date.now() / 1000) + 90 * 24 * 3600, // TTL: 90 days
    },
  }));
}

export async function clearProgress(pid, videoId) {
  await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { PK: `PROFILE#${pid}`, SK: `PROGRESS#${videoId}` } }));
}

export async function setListed(pid, videoId, listed) {
  const Key = { PK: `PROFILE#${pid}`, SK: `LIST#${videoId}` };
  if (listed) {
    await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...Key, videoId, addedAt: new Date().toISOString() } }));
  } else {
    await ddb.send(new DeleteCommand({ TableName: TABLE, Key }));
  }
}

export async function getStats(name) {
  const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: { PK: 'STATS', SK: name } }));
  return res.Item || null;
}

export async function putStats(name, data) {
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { PK: 'STATS', SK: name, ...data, updatedAt: new Date().toISOString() } }));
}

function clean(item) {
  const { PK, SK, GSI1PK, GSI1SK, type, ...rest } = item;
  return rest;
}
