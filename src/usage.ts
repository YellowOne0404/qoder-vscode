import type { UsageInfo } from '@qoder-ai/qoder-agent-sdk';
import type { QoderAuth } from './auth.js';
import { QoderMetadataSession } from './modelCatalogService.js';

/** One-shot usage helper for callers outside the long-lived provider. */
export async function fetchUsage(
  credentials: QoderAuth,
  cwd: string,
): Promise<UsageInfo | null> {
  const session = new QoderMetadataSession();
  try {
    return await session.getUsageInfo(credentials, cwd);
  } finally {
    await session.close();
  }
}