import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserRole } from '@raingutters/shared';
import { verifyAccessToken } from '../modules/auth/token.service.js';

export interface AuthenticatedContext {
  userId: string;
  role: UserRole;
  deviceId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthenticatedContext;
  }
}

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const header = request.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    await reply.status(401).send({
      error: 'UNAUTHORIZED',
      message: 'Missing or invalid Authorization Bearer header',
    });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    await reply.status(401).send({
      error: 'UNAUTHORIZED',
      message: 'Empty Bearer token',
    });
    return;
  }

  try {
    request.authUser = await verifyAccessToken(token);
  } catch {
    await reply.status(401).send({
      error: 'UNAUTHORIZED',
      message: 'Invalid or expired access token',
    });
    return;
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return async function roleGuard(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    if (!request.authUser) {
      await reply.status(401).send({
        error: 'UNAUTHORIZED',
        message: 'Authentication required',
      });
      return;
    }

    if (!allowedRoles.includes(request.authUser.role)) {
      await reply.status(403).send({
        error: 'FORBIDDEN',
        message: `Role ${request.authUser.role} is not permitted for this operation`,
      });
      return;
    }
  };
}
