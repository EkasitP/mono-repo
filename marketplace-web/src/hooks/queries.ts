import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../lib/api';
import type { AuthResponse, ChatSearchResult, Order, Product, Recommendation, Store } from '../lib/types';

export const qk = {
  products: ['products'] as const,
  product: (id: string) => ['products', id] as const,
  orders: ['orders'] as const,
  recommendations: ['recommendations'] as const,
  stores: ['stores'] as const,
  storeOrders: (id: string) => ['stores', id, 'orders'] as const,
};

// --- queries ---

export function useProducts() {
  return useQuery({ queryKey: qk.products, queryFn: () => apiRequest<Product[]>('/products') });
}

export function useProduct(id: string) {
  return useQuery({
    queryKey: qk.product(id),
    queryFn: () => apiRequest<Product>(`/products/${id}`),
    enabled: Boolean(id),
  });
}

export function useOrders(enabled = true) {
  return useQuery({
    queryKey: qk.orders,
    queryFn: () => apiRequest<Order[]>('/orders'),
    enabled,
  });
}

export function useRecommendations(enabled = true) {
  return useQuery({
    queryKey: qk.recommendations,
    queryFn: () => apiRequest<Recommendation[]>('/recommendations'),
    enabled,
  });
}

export function useStores() {
  return useQuery({ queryKey: qk.stores, queryFn: () => apiRequest<Store[]>('/stores') });
}

export function useStoreOrders(storeId: string, enabled = true) {
  return useQuery({
    queryKey: qk.storeOrders(storeId),
    queryFn: () => apiRequest<Order[]>(`/stores/${storeId}/orders`),
    enabled: enabled && Boolean(storeId),
  });
}

// --- mutations ---

export interface Credentials {
  email: string;
  password: string;
}
export interface RegisterInput extends Credentials {
  name: string;
}

export function useLogin() {
  return useMutation({
    mutationFn: (input: Credentials) =>
      apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: input }),
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      apiRequest<AuthResponse>('/auth/register', { method: 'POST', body: input }),
  });
}

export interface PlaceOrderInput {
  items: Array<{ productId: string; quantity: number }>;
}

export function usePlaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PlaceOrderInput) =>
      apiRequest<Order>('/orders', { method: 'POST', body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.orders });
      qc.invalidateQueries({ queryKey: qk.products });
      qc.invalidateQueries({ queryKey: qk.recommendations });
      qc.invalidateQueries({ queryKey: ['stores'] });
    },
  });
}

export function useChatSearch() {
  return useMutation({
    mutationFn: (message: string) =>
      apiRequest<ChatSearchResult>('/search/chat', { method: 'POST', body: { message } }),
  });
}

export interface CreateProductInput {
  name: string;
  description?: string;
  storeId?: string;
}

export function useCreateProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProductInput) =>
      apiRequest<Product>('/products', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.products }),
  });
}

export interface UpdateProductInput {
  id: string;
  name?: string;
  description?: string;
}

export function useUpdateProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateProductInput) =>
      apiRequest<Product>(`/products/${id}`, { method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.products }),
  });
}

export interface CreateStoreInput {
  name: string;
  slug: string;
  description?: string;
  owner: { email: string; password: string; name: string };
}

export function useCreateStore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateStoreInput) =>
      apiRequest<{ store: Store; owner: { id: string; email: string } }>('/stores', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.stores }),
  });
}
