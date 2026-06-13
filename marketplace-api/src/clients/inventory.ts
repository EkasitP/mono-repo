import { config } from '../config.js';
import { fetchNumericField } from './http.js';

export function getStock(productId: string): Promise<number | null> {
  return fetchNumericField(`${config.inventoryUrl}/stock/${productId}`, 'stock');
}
