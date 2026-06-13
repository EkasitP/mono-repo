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
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.sub !== 'string' ||
    !ROLES.includes((decoded as { role?: RoleName }).role as RoleName) ||
    !(
      (decoded as { storeId?: unknown }).storeId === null ||
      typeof (decoded as { storeId?: unknown }).storeId === 'string'
    )
  ) {
    throw new Error('invalid token payload');
  }
  return decoded as TokenClaims;
}
