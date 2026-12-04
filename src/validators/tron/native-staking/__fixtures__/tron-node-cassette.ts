import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TronWeb } from 'tronweb';

/**
 * Replays recorded TronGrid responses so the SDK construction tests run offline: keyless
 * TronGrid answers most of them with HTTP 429. Run with `TRON_RECORD_FIXTURES=1` to refresh
 * `tron-node-responses.json` from the live node; responses a filtered run doesn't request are kept.
 */
export const isRecordingTronFixtures = process.env.TRON_RECORD_FIXTURES === '1';

const FIXTURE_PATH = join(__dirname, 'tron-node-responses.json');
const RECORD_RETRIES = 6;
const RECORD_RETRY_DELAY_MS = 2_000;

type NodeRequest = (
  url: string,
  payload?: unknown,
  method?: string,
) => Promise<unknown>;

const readRecordedResponses = (): Record<string, unknown> =>
  isRecordingTronFixtures && !existsSync(FIXTURE_PATH)
    ? {}
    : JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const toKey = (url: string, payload: unknown, method: string): string =>
  `${method.toLowerCase()} ${url} ${JSON.stringify(payload ?? {})}`;

const isRateLimited = (error: unknown): boolean =>
  (error as { response?: { status?: number } })?.response?.status === 429;

const requestWithRetry = async (
  request: NodeRequest,
  args: [string, unknown, string],
): Promise<unknown> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request(...args);
    } catch (error) {
      if (!isRateLimited(error) || attempt >= RECORD_RETRIES) throw error;
      await sleep(RECORD_RETRY_DELAY_MS * attempt);
    }
  }
};

/** Routes `tronWeb`'s full-node requests through the recorded responses. */
export const useTronNodeCassette = (tronWeb: TronWeb): { save: () => void } => {
  const recorded = readRecordedResponses();
  const fullNode = tronWeb.fullNode as unknown as { request: NodeRequest };
  const liveRequest = fullNode.request.bind(fullNode);

  fullNode.request = async (url, payload = {}, method = 'get') => {
    const key = toKey(url, payload, method);
    if (isRecordingTronFixtures) {
      recorded[key] = await requestWithRetry(liveRequest, [
        url,
        payload,
        method,
      ]);
      return recorded[key];
    }
    if (!(key in recorded)) {
      throw new Error(
        `No recorded TronGrid response for "${key}"; rerun with TRON_RECORD_FIXTURES=1`,
      );
    }
    return structuredClone(recorded[key]);
  };

  return {
    save: () => {
      if (!isRecordingTronFixtures) return;
      const sorted = Object.fromEntries(
        Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b)),
      );
      writeFileSync(FIXTURE_PATH, `${JSON.stringify(sorted, null, 2)}\n`);
    },
  };
};
