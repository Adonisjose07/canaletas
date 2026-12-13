import type { FastifyInstance } from 'fastify';
import { Prisma, type PrismaClient } from '@raingutters/database';
import {
  AccountStatus,
  PasswordAlgo,
  UserRole,
  generateUuidV7,
  loginInputSchema,
  refreshInputSchema,
} from '@raingutters/shared';
import { getEnvConfig } from '../../config/env.js';
import { authenticate } from '../../plugins/auth.js';
import {
  hashPasswordArgon2id,
  verifyPassword,
} from './password.service.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from './token.service.js';

function sanitizeUser<
  T extends {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    username: string | null;
    role: string;
    accountStatus: string;
    isPreferred: boolean;
  },
>(user: T) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    username: user.username,
    role: user.role,
    accountStatus: user.accountStatus,
    isPreferred: user.isPreferred,
  };
}

export function registerAuthRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
): void {
  const cfg = getEnvConfig();

  app.post(
    '/api/v1/auth/login',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const body = loginInputSchema.parse(request.body);
      const user = await prisma.user.findFirst({
        where: {
          OR: [
            { username: { equals: body.identifier, mode: 'insensitive' } },
            { email: { equals: body.identifier, mode: 'insensitive' } },
          ],
        },
      });

      if (!user) {
        return reply.status(401).send({
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid username/email or password',
        });
      }

      if (
        user.deletedAt !== null ||
        user.accountStatus === AccountStatus.QUARANTINED ||
        user.accountStatus === AccountStatus.SUSPENDED
      ) {
        return reply.status(403).send({
          error: 'ACCOUNT_DISABLED',
          message: 'Account is suspended, quarantined, or deleted',
        });
      }

      if (user.role === UserRole.CUSTOMER) {
        return reply.status(403).send({
          error: 'FORBIDDEN',
          message: 'Customer accounts cannot access the Admin API',
        });
      }

      if (!user.passwordHash || user.passwordAlgo === PasswordAlgo.NONE) {
        return reply.status(401).send({
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid username/email or password',
        });
      }

      const verified = await verifyPassword(
        body.password,
        user.passwordHash,
        user.passwordAlgo,
      );
      if (!verified.valid) {
        return reply.status(401).send({
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid username/email or password',
        });
      }

      const now = new Date();
      const newArgonHash = verified.needsRehash
        ? await hashPasswordArgon2id(body.password)
        : null;
      const { rawToken, tokenHash } = generateRefreshToken();
      const expiresAt = new Date(
        now.getTime() + cfg.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
      );

      const { device } = await prisma.$transaction(async (tx) => {
        if (newArgonHash) {
          await tx.user.update({
            where: { id: user.id },
            data: {
              passwordHash: newArgonHash,
              passwordAlgo: PasswordAlgo.ARGON2ID,
            },
          });
        }

        const existingDevice = await tx.device.findFirst({
          where: {
            userId: user.id,
            deviceName: body.deviceName,
            platform: body.platform,
            revokedAt: null,
          },
        });

        const activeDevice = existingDevice
          ? await tx.device.update({
              where: { id: existingDevice.id },
              data: {
                appVersion: body.appVersion ?? existingDevice.appVersion,
                lastSeenAt: now,
              },
            })
          : await tx.device.create({
              data: {
                id: generateUuidV7(),
                userId: user.id,
                deviceName: body.deviceName,
                platform: body.platform,
                appVersion: body.appVersion ?? null,
                lastSeenAt: now,
              },
            });

        await tx.refreshToken.create({
          data: {
            id: generateUuidV7(),
            userId: user.id,
            deviceId: activeDevice.id,
            tokenHash,
            familyId: generateUuidV7(),
            expiresAt,
          },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            actorUserId: user.id,
            deviceId: activeDevice.id,
            ipAddress: request.ip,
            action: verified.needsRehash
              ? 'AUTH_LOGIN_AND_REHASH_ARGON2ID'
              : 'AUTH_LOGIN',
            entityType: 'users',
            entityId: user.id,
            afterJson: {
              deviceName: activeDevice.deviceName,
              platform: activeDevice.platform,
              rehashedToArgon2id: verified.needsRehash,
            } as Prisma.InputJsonValue,
          },
        });

        return { device: activeDevice };
      });

      const accessToken = await signAccessToken({
        userId: user.id,
        role: user.role as UserRole,
        deviceId: device.id,
      });

      return reply.status(200).send({
        accessToken,
        refreshToken: rawToken,
        expiresInSeconds: cfg.accessTokenTtlSeconds,
        user: sanitizeUser(user),
        device: {
          id: device.id,
          deviceName: device.deviceName,
          platform: device.platform,
          appVersion: device.appVersion,
        },
      });
    },
  );

  app.post('/api/v1/auth/refresh', async (request, reply) => {
    const body = refreshInputSchema.parse(request.body);
    const tokenHash = hashRefreshToken(body.refreshToken);

    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true, device: true },
    });

    if (!existing) {
      return reply.status(401).send({
        error: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is invalid',
      });
    }

    const now = new Date();

    // Reuse detection: if an already-revoked token is replayed, revoke entire family
    if (existing.revokedAt !== null) {
      await prisma.$transaction(async (tx) => {
        await tx.refreshToken.updateMany({
          where: {
            familyId: existing.familyId,
            revokedAt: null,
          },
          data: { revokedAt: now },
        });
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            actorUserId: existing.userId,
            deviceId: existing.deviceId,
            ipAddress: request.ip,
            action: 'REFRESH_TOKEN_REUSE_DETECTED',
            entityType: 'refresh_tokens',
            entityId: existing.id,
            afterJson: {
              familyId: existing.familyId,
            } as Prisma.InputJsonValue,
          },
        });
      });

      return reply.status(401).send({
        error: 'REFRESH_TOKEN_REUSED',
        message: 'Refresh token reuse detected; session family revoked',
      });
    }

    if (
      existing.expiresAt <= now ||
      existing.device.revokedAt !== null ||
      existing.user.deletedAt !== null ||
      existing.user.accountStatus !== AccountStatus.ACTIVE ||
      existing.user.role === UserRole.CUSTOMER
    ) {
      return reply.status(401).send({
        error: 'SESSION_EXPIRED',
        message: 'Refresh token expired or device/account inactive',
      });
    }

    const { rawToken: nextRawToken, tokenHash: nextTokenHash } =
      generateRefreshToken();
    const nextTokenId = generateUuidV7();
    const nextExpiresAt = new Date(
      now.getTime() + cfg.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    );

    await prisma.$transaction(async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: nextTokenId,
          userId: existing.userId,
          deviceId: existing.deviceId,
          tokenHash: nextTokenHash,
          familyId: existing.familyId,
          expiresAt: nextExpiresAt,
        },
      });
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: {
          revokedAt: now,
          replacedByTokenId: nextTokenId,
        },
      });
      await tx.device.update({
        where: { id: existing.deviceId },
        data: { lastSeenAt: now },
      });
    });

    const accessToken = await signAccessToken({
      userId: existing.user.id,
      role: existing.user.role as UserRole,
      deviceId: existing.deviceId,
    });

    return reply.status(200).send({
      accessToken,
      refreshToken: nextRawToken,
      expiresInSeconds: cfg.accessTokenTtlSeconds,
    });
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    const body = refreshInputSchema.parse(request.body);
    const tokenHash = hashRefreshToken(body.refreshToken);
    const now = new Date();

    await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: now },
    });

    return reply.status(200).send({ ok: true });
  });

  app.get(
    '/api/v1/auth/me',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const authUser = request.authUser!;
      const user = await prisma.user.findUnique({
        where: { id: authUser.userId },
      });

      if (!user || user.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'User not found',
        });
      }

      const devices = await prisma.device.findMany({
        where: { userId: user.id, revokedAt: null },
        orderBy: { lastSeenAt: 'desc' },
      });

      return reply.status(200).send({
        user: sanitizeUser(user),
        currentDeviceId: authUser.deviceId,
        devices: devices.map((d) => ({
          id: d.id,
          deviceName: d.deviceName,
          platform: d.platform,
          appVersion: d.appVersion,
          lastSyncSeq: Number(d.lastSyncSeq),
          lastSeenAt: d.lastSeenAt,
        })),
      });
    },
  );

  app.post(
    '/api/v1/auth/devices/:deviceId/revoke',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { deviceId } = request.params as { deviceId: string };
      const authUser = request.authUser!;

      const device = await prisma.device.findUnique({
        where: { id: deviceId },
      });
      if (!device) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Device not found',
        });
      }

      const isAdmin =
        authUser.role === UserRole.ADMIN ||
        authUser.role === UserRole.SUPER_ADMIN;
      if (device.userId !== authUser.userId && !isAdmin) {
        return reply.status(403).send({
          error: 'FORBIDDEN',
          message: 'You cannot revoke another user device',
        });
      }

      const now = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.device.update({
          where: { id: deviceId },
          data: { revokedAt: now },
        });
        await tx.refreshToken.updateMany({
          where: { deviceId, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            actorUserId: authUser.userId,
            deviceId: authUser.deviceId,
            ipAddress: request.ip,
            action: 'DEVICE_REVOKED',
            entityType: 'devices',
            entityId: deviceId,
          },
        });
      });

      return reply.status(200).send({ ok: true, deviceId });
    },
  );
}
