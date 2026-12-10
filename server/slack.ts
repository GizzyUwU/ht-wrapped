import { env } from './env';

export function slackConfigured(): boolean {
  return Boolean(env.slackBotToken || env.slackWebhookUrl);
}

export interface WrappedReadyMessage {
  slackId: string | null;
  name: string;
  year: number;
  url: string;
}

/** Best-effort Slack ping: a DM when a bot token is available, otherwise a webhook post. */
export async function notifyWrappedReady(message: WrappedReadyMessage): Promise<void> {
  const text = `Your Hackatime Wrapped ${message.year} is ready! ${message.url}`;

  try {
    if (env.slackBotToken && message.slackId) {
      const response = await fetch('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.slackBotToken}`,
          'content-type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({
          channel: message.slackId,
          text,
          unfurl_links: false,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await response.json()) as { ok?: boolean; error?: string };
      if (!body.ok) console.warn('[wrapped] Slack DM failed:', body.error ?? response.statusText);
      return;
    }

    if (env.slackWebhookUrl) {
      const mention = message.slackId ? `<@${message.slackId}> ` : '';
      await fetch(env.slackWebhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: `${mention}${text}`, unfurl_links: false }),
        signal: AbortSignal.timeout(10_000),
      });
    }
  } catch (error) {
    console.warn('[wrapped] could not send Slack notification:', error instanceof Error ? error.message : error);
  }
}
