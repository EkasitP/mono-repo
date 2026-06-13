import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export type RoleName = 'ADMIN' | 'STORE_OWNER' | 'CUSTOMER';

const ROLES: RoleName[] = ['ADMIN', 'STORE_OWNER', 'CUSTOMER'];

export type TokenClaims = {
  sub: string;
  role: RoleName;
  storeId: string | null;
};

export function signToken(claims: TokenClaims): string {
  return jwt.sign(claims, config.jwtSecret, { expiresIn: '1d' });
}

export function verifyToken(token: string): TokenClaims {
  const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  if (typeof decoded !== 'object' || decoded === null) {
    throw new Error('invalid token payload');
  }
  const claims = decoded as Record<string, unknown>;
  if (
    typeof claims.sub !== 'string' ||
    !ROLES.includes(claims.role as RoleName) ||
    !(claims.storeId === null || typeof claims.storeId === 'string')
  ) {
    throw new Error('invalid token payload');
  }
  return decoded as TokenClaims;
}
