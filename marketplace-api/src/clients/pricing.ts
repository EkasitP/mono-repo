import { config } from '../config.js';
import { fetchNumericField } from './http.js';

export function getPrice(productId: string): Promise<number | null> {
  return fetchNumericField(`${config.pricingUrl}/price/${productId}`, 'price');
}
