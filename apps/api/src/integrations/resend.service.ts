import { getEnvConfig } from '../config/env.js';

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  id: string;
  mode: 'live' | 'dry_run';
}

export interface ResendService {
  sendEmail: (input: SendEmailInput) => Promise<SendEmailResult>;
}

export function createResendService(apiKeyOverride?: string): ResendService {
  const cfg = getEnvConfig();
  const apiKey = apiKeyOverride ?? cfg.resendApiKey;

  return {
    async sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
      const recipients = Array.isArray(input.to) ? input.to : [input.to];

      if (!apiKey) {
        return {
          id: `dry-run-${Date.now()}`,
          mode: 'dry_run',
        };
      }

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: cfg.resendFromEmail,
          to: recipients,
          subject: input.subject,
          html: input.html,
          ...(input.text ? { text: input.text } : {}),
        }),
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(
          `Resend API failed (${response.status}): ${errBody.slice(0, 200)}`,
        );
      }

      const json = (await response.json()) as { id?: string };
      return {
        id: json.id ?? `resend-${Date.now()}`,
        mode: 'live',
      };
    },
  };
}
