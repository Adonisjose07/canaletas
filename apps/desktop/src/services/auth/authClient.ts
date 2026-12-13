import type { LoginInput } from '@raingutters/shared';

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface AuthenticatedUserInfo {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  username: string | null;
  role: string;
  accountStatus: string;
  isPreferred: boolean;
}

export interface AuthSession {
  apiUrl: string;
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  user: AuthenticatedUserInfo;
  deviceId: string;
  deviceName: string;
}

export class AuthClient {
  private readonly fetchFn: FetchLike;

  constructor(fetchFn: FetchLike = (u, init) => globalThis.fetch(u, init)) {
    this.fetchFn = fetchFn;
  }

  async login(
    apiUrl: string,
    input: LoginInput,
  ): Promise<AuthSession> {
    const baseUrl = apiUrl.replace(/\/+$/, '');
    const res = await this.fetchFn(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Login failed (${res.status}): ${errBody}`);
    }

    const data = (await res.json()) as {
      accessToken: string;
      refreshToken: string;
      expiresInSeconds: number;
      user: AuthenticatedUserInfo;
      device: { id: string; deviceName: string };
    };

    return {
      apiUrl: baseUrl,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresAtMs: Date.now() + data.expiresInSeconds * 1000,
      user: data.user,
      deviceId: data.device.id,
      deviceName: data.device.deviceName,
    };
  }

  async refresh(session: AuthSession): Promise<AuthSession> {
    const res = await this.fetchFn(`${session.apiUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });

    if (!res.ok) {
      throw new Error(`Session refresh failed (${res.status})`);
    }

    const data = (await res.json()) as {
      accessToken: string;
      refreshToken: string;
      expiresInSeconds: number;
    };

    return {
      ...session,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresAtMs: Date.now() + data.expiresInSeconds * 1000,
    };
  }

  async logout(session: AuthSession): Promise<void> {
    try {
      await this.fetchFn(`${session.apiUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
    } catch {
      // Ignore network errors on offline logout
    }
  }
}
