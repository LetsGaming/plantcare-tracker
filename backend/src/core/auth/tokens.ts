import jwt, { type SignOptions } from 'jsonwebtoken';
import { getConfig } from '../config';
import { GUEST_SESSION_POLICY, USER_SESSION_POLICY, sessionStore } from './sessions';

const JWT_ALGORITHMS: jwt.Algorithm[] = ['HS256'];

export interface TokenIdentity {
  id: number;
  username: string;
  role: string;
}

export interface JwtPayload extends TokenIdentity {
  sid: string;
}

export interface AuthUser extends TokenIdentity {
  sid?: string;
}

export interface Viewer {
  id: number;
  isGuest: boolean;
}

export const ROLE = {
  ADMIN: 'admin',
  USER: 'user',
  GUEST: 'guest',
} as const;

const hasRole = (role: string | undefined, expected: string): boolean =>
  role?.toLowerCase() === expected;

export const isGuestRole = (role: string | undefined): boolean => hasRole(role, ROLE.GUEST);

export const isAdminRole = (role: string | undefined): boolean => hasRole(role, ROLE.ADMIN);

const claimsOf = (user: TokenIdentity, sid: string): JwtPayload => ({
  id: user.id,
  username: user.username,
  role: user.role,
  sid,
});

export const signAccessToken = (user: TokenIdentity, sid: string): string => {
  const { secret, expiration } = getConfig().jwt;
  const options: SignOptions = { expiresIn: expiration as SignOptions['expiresIn'] };
  return jwt.sign(claimsOf(user, sid), secret, options);
};

export const generateTokens = (user: TokenIdentity, sid: string) => {
  const { refreshSecret, refreshExpiration } = getConfig().jwt;
  const options: SignOptions = { expiresIn: refreshExpiration as SignOptions['expiresIn'] };
  return {
    accessToken: signAccessToken(user, sid),
    refreshToken: jwt.sign(claimsOf(user, sid), refreshSecret, options),
  };
};

export const issueSession = async (user: TokenIdentity) => {
  const policy = isGuestRole(user.role) ? GUEST_SESSION_POLICY : USER_SESSION_POLICY;
  return generateTokens(user, await sessionStore.create(user.id, policy));
};

const hasSessionClaims = (decoded: unknown): decoded is JwtPayload => {
  const d = decoded as Partial<JwtPayload> | null;
  return (
    typeof d === 'object' &&
    d !== null &&
    typeof d.id === 'number' &&
    typeof d.sid === 'string' &&
    typeof d.role === 'string'
  );
};

export const isValidAccessToken = (token: string): boolean => {
  try {
    jwt.verify(token, getConfig().jwt.secret, { algorithms: JWT_ALGORITHMS });
    return true;
  } catch {
    return false;
  }
};

export const readAccessSession = async (token: string): Promise<JwtPayload | null> => {
  try {
    const decoded = jwt.verify(token, getConfig().jwt.secret, { algorithms: JWT_ALGORITHMS });
    if (!hasSessionClaims(decoded)) return null;
    return (await sessionStore.has(decoded.id, decoded.sid)) ? decoded : null;
  } catch {
    return null;
  }
};

/** Does not check the session: logout ignores expiry and missing sessions. */
export const verifyRefreshToken = (
  token: string,
  options: { ignoreExpiration?: boolean } = {},
): JwtPayload | null => {
  try {
    const decoded = jwt.verify(token, getConfig().jwt.refreshSecret, {
      algorithms: JWT_ALGORITHMS,
      ignoreExpiration: options.ignoreExpiration ?? false,
    });
    return hasSessionClaims(decoded) ? decoded : null;
  } catch {
    return null;
  }
};
