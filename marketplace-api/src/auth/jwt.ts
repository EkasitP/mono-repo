import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export type RoleName = 'ADMIN' | 'STORE_OWNER' | 'CUSTOMER';

export type TokenClaims = {
  sub: string;
  role: RoleName;
  storeId: string | null;
};

export function signToken(claims: TokenClaims): string {
  return jwt.sign(claims, config.jwtSecret, { expiresIn: '1d' });
}

export function verifyToken(token: string): TokenClaims {
  return jwt.verify(token, config.jwtSecret) as TokenClaims;
}
