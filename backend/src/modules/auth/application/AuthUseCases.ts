/**
 * modules/auth/application/AuthUseCases.ts
 *
 * Use cases for registration, login (user + guest), token refresh,
 * logout, SSE tickets, and profile management. Validation goes through
 * the shared parseOrThrow helper.
 */

import crypto from 'node:crypto';
import { z } from 'zod';
import type { AccountDeleter, ImageFileRemover, UserRepository } from '../domain/User';
import {
  ValidationError,
  UnauthorizedError,
  NotFoundError,
  ConflictError,
} from '../../../core/errors';
import { parseOrThrow } from '../../../core/validation';
import { createModuleLogger } from '../../../core/logging';
import {
  hashPassword,
  verifyPassword,
  issueSession,
  signAccessToken,
  sessionStore,
  ticketStore,
  verifyRefreshToken,
} from '../../../core/auth';

const log = createModuleLogger('Auth');

// ── Schemas ───────────────────────────────────────────────────────────────────

const USERNAME_MIN = 3;
const USERNAME_MAX = 64;
const PASSWORD_MIN = 8;
/** Matches the input limit of legacy bcrypt hashes, which ignore everything past 72 bytes. */
const PASSWORD_MAX_BYTES = 72;
/** A longer login input may only share a 72 byte prefix with a legacy password, so it is never rehashed. */
const BCRYPT_INPUT_MAX_BYTES = 72;
const LOGIN_PASSWORD_MAX = 1024;

const usernameRule = z
  .string()
  .min(USERNAME_MIN, `Username must be at least ${USERNAME_MIN} characters`)
  .max(USERNAME_MAX, `Username must be at most ${USERNAME_MAX} characters`);

const passwordRule = z
  .string()
  .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`)
  .refine((p) => Buffer.byteLength(p, 'utf8') <= PASSWORD_MAX_BYTES, {
    message: `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
  });

const RegisterSchema = z.object({ username: usernameRule, password: passwordRule });

/** Login stays lenient so accounts created under older rules keep working. */
const LoginSchema = z.object({
  username: z.string().min(1, 'Username is required').max(USERNAME_MAX),
  password: z.string().min(1, 'Password is required').max(LOGIN_PASSWORD_MAX),
});

const profileFields = {
  username: usernameRule.optional(),
  password: passwordRule.optional(),
  passwordConfirmation: z.string().optional(),
};

const hasProfileChange = (d: { username?: string; password?: string }): boolean =>
  d.username !== undefined || d.password !== undefined;

export const UpdateProfileSchema = z.object(profileFields).refine(hasProfileChange, {
  message: 'No fields provided',
});

const currentPasswordRule = z
  .string({ error: 'Current password is required' })
  .min(1, 'Current password is required')
  .max(LOGIN_PASSWORD_MAX);

export const UpdateOwnProfileSchema = z
  .object({ ...profileFields, currentPassword: currentPasswordRule })
  .refine(hasProfileChange, { message: 'No fields provided' });

const DeleteOwnAccountSchema = z.object({ currentPassword: currentPasswordRule });

// ── Use Cases ─────────────────────────────────────────────────────────────────

let dummyHashPromise: Promise<string> | undefined;
/** Verified when the user is unknown so response time does not reveal which usernames exist. */
const dummyHash = (): Promise<string> =>
  (dummyHashPromise ??= hashPassword(crypto.randomBytes(16).toString('hex')));

/** A wrong value is a 400, never a 401: clients treat a 401 as an expired token and sign out. */
const assertCurrentPassword = async (
  repo: Pick<UserRepository, 'findById'>,
  userId: number,
  currentPassword: string,
): Promise<void> => {
  const user = await repo.findById(userId);
  if (!user) throw new NotFoundError('User');
  const check = await verifyPassword(currentPassword, user.password);
  if (!check.ok) {
    throw new ValidationError('Current password is incorrect', {
      currentPassword: 'Current password is incorrect',
    });
  }
};

type Tokens = { accessToken: string; refreshToken: string };

export const authUseCases = ({
  users,
  accounts,
  files,
}: {
  users: UserRepository;
  accounts: AccountDeleter;
  files: ImageFileRemover;
}) => {
  /**
   * Best effort: a failed upgrade keeps the old hash, which still verifies, and a
   * concurrent password change makes the compare-and-swap a no-op.
   */
  const upgradeHash = async (userId: number, oldHash: string, password: string): Promise<void> => {
    try {
      await users.updatePasswordHash(userId, oldHash, await hashPassword(password));
    } catch (err: unknown) {
      log.warn(`Could not upgrade the password hash of user ${userId}`, { err });
    }
  };

  const applyProfile = async (
    userId: number,
    fields: z.infer<typeof UpdateProfileSchema>,
  ): Promise<void> => {
    const updateFields: Record<string, unknown> = { ...fields };

    if (fields.password) {
      if (!fields.passwordConfirmation) {
        throw new ValidationError('Password confirmation is required');
      }
      if (fields.password !== fields.passwordConfirmation) {
        throw new ValidationError('Passwords do not match');
      }
      updateFields['password'] = await hashPassword(fields.password);
      delete updateFields['passwordConfirmation'];
    }

    if (fields.username !== undefined) {
      const taken = await users.findByUsername(fields.username);
      if (taken && taken.id !== userId) throw new ConflictError('Username already exists');
    }

    const updated = await users.update(userId, updateFields);
    if (!updated) throw new NotFoundError('User');

    // Credentials changed, so every existing session must re-authenticate.
    sessionStore.deleteAll(userId);
  };

  const deleteProfile = async (userId: number): Promise<void> => {
    const removed = await accounts.deleteAccount(userId);
    if (!removed) throw new NotFoundError('User');
    sessionStore.deleteAll(userId);
    await files.removeFiles(removed);
  };

  return {
    register: async (input: unknown): Promise<{ id: number; username: string }> => {
      const { username, password } = parseOrThrow(
        RegisterSchema,
        input,
        'Username and password are required',
      );

      const existing = await users.findByUsername(username);
      if (existing) throw new ConflictError('Username already exists');

      return users.create(username, await hashPassword(password));
    },

    login: async (input: unknown): Promise<Tokens> => {
      const { username, password } = parseOrThrow(
        LoginSchema,
        input,
        'Username and password are required',
      );

      const user = await users.findByUsername(username);
      const check = await verifyPassword(password, user?.password ?? (await dummyHash()));
      if (!user || !check.ok) throw new UnauthorizedError('Invalid credentials');
      if (check.needsRehash && Buffer.byteLength(password, 'utf8') <= BCRYPT_INPUT_MAX_BYTES) {
        await upgradeHash(user.id, user.password, password);
      }

      return issueSession({ id: user.id, username: user.username, role: user.role });
    },

    guestLogin: async (): Promise<Tokens> => {
      const guest = await users.findByUsername('guest');
      if (!guest) throw new NotFoundError('Guest user');

      return issueSession({ id: guest.id, username: guest.username, role: guest.role });
    },

    refresh: (refreshToken: string | undefined): string => {
      if (!refreshToken) throw new UnauthorizedError('Refresh token required');

      const claims = verifyRefreshToken(refreshToken);
      if (!claims || !sessionStore.has(claims.id, claims.sid)) {
        throw new UnauthorizedError('Invalid refresh token');
      }

      return signAccessToken(
        { id: claims.id, username: claims.username, role: claims.role },
        claims.sid,
      );
    },

    logout: (refreshToken: string | undefined): void => {
      if (!refreshToken) return;
      const claims = verifyRefreshToken(refreshToken, { ignoreExpiration: true });
      if (claims) sessionStore.end(claims.id, claims.sid);
    },

    requestTicket: (userId: number): string => ticketStore.create(userId),

    /** Changes the caller's own account; the current password must match first. */
    updateOwnProfile: async (userId: number, input: unknown): Promise<void> => {
      const { currentPassword, ...fields } = parseOrThrow(
        UpdateOwnProfileSchema,
        input,
        'Current password and at least one field are required',
      );
      await assertCurrentPassword(users, userId, currentPassword);
      await applyProfile(userId, fields);
    },

    /** Changes any account without a password check. Only for admin routes. */
    updateProfile: async (userId: number, input: unknown): Promise<void> => {
      const fields = parseOrThrow(UpdateProfileSchema, input, 'No fields provided');
      await applyProfile(userId, fields);
    },

    deleteOwnProfile: async (userId: number, input: unknown): Promise<void> => {
      const { currentPassword } = parseOrThrow(
        DeleteOwnAccountSchema,
        input ?? {},
        'Current password is required',
      );
      await assertCurrentPassword(users, userId, currentPassword);
      await deleteProfile(userId);
    },

    deleteProfile,
  };
};
