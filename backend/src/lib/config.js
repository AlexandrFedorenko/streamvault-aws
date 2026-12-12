// Runtime configuration: SSM Parameter Store + Secrets Manager, cached per container.
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const ssm = new SSMClient({});
const secrets = new SecretsManagerClient({});
const cache = new Map();
const TTL_MS = 5 * 60 * 1000;

async function cached(key, load) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  cache.set(key, { value, expires: Date.now() + TTL_MS });
  return value;
}

export function param(name, fallback) {
  return cached(`param:${name}`, async () => {
    try {
      const res = await ssm.send(new GetParameterCommand({ Name: `${process.env.PARAM_PREFIX}/${name}` }));
      return res.Parameter?.Value ?? fallback;
    } catch (err) {
      console.warn(`SSM ${name} unavailable: ${err.name}`);
      return fallback;
    }
  });
}

/** OpenRouter API key from Secrets Manager (encrypted with the stack's KMS key). */
export function aiKey() {
  return cached('secret:ai', async () => {
    if (!process.env.AI_SECRET_ID) return '';
    try {
      const res = await secrets.send(new GetSecretValueCommand({ SecretId: process.env.AI_SECRET_ID }));
      return JSON.parse(res.SecretString || '{}').apiKey || '';
    } catch (err) {
      console.warn(`Secret unavailable: ${err.name}`);
      return '';
    }
  });
}
