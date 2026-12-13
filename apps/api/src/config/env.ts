export interface ApiEnvConfig {
  nodeEnv: string;
  port: number;
  apiHost: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  corsOrigin: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  resendApiKey: string;
  resendFromEmail: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
}

let cachedEnv: ApiEnvConfig | undefined;

export function loadEnvConfig(
  env: NodeJS.ProcessEnv = process.env,
): ApiEnvConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';

  const jwtAccessSecret =
    env.JWT_ACCESS_SECRET?.trim() ||
    (isProd ? '' : 'dev-local-jwt-access-secret-change-in-production-0123456789');
  const jwtRefreshSecret =
    env.JWT_REFRESH_SECRET?.trim() ||
    (isProd ? '' : 'dev-local-jwt-refresh-secret-change-in-production-0123456789');

  if (isProd && (jwtAccessSecret.length < 32 || jwtRefreshSecret.length < 32)) {
    throw new Error(
      'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set (>= 32 chars) in production.',
    );
  }

  return {
    nodeEnv,
    port: Number(env.PORT ?? 3000),
    apiHost: env.API_HOST ?? '0.0.0.0',
    jwtAccessSecret,
    jwtRefreshSecret,
    corsOrigin: env.CORS_ORIGIN ?? '*',
    stripeSecretKey: env.STRIPE_SECRET_KEY?.trim() ?? '',
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET?.trim() ?? '',
    resendApiKey: env.RESEND_API_KEY?.trim() ?? '',
    resendFromEmail:
      env.RESEND_FROM_EMAIL?.trim() || 'RainGutters <noreply@raingutters.local>',
    accessTokenTtlSeconds: 900, // 15 minutes
    refreshTokenTtlDays: 30,
  };
}

export function getEnvConfig(): ApiEnvConfig {
  if (!cachedEnv) {
    cachedEnv = loadEnvConfig();
  }
  return cachedEnv;
}
