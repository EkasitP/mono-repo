export type Role = 'ADMIN' | 'STORE_OWNER' | 'CUSTOMER';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  storeId: string | null;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface StoreRef {
  id: string;
  name: string;
  slug: string;
}

export interface Store {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface Product {
  id: string;
  name: string;
  description: string | null;
  storeId: string;
  createdAt: string;
  price: number | null;
  stock: number | null;
  ratingAvg: number | null;
  ratingCount: number;
  store: StoreRef;
}

export interface Review {
  id: string;
  rating: number;
  body: string;
  author: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductReviews {
  average: number | null;
  count: number;
  reviews: Review[];
  viewer?: { canReview: boolean; myReviewId: string | null };
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  storeId: string;
  quantity: number;
  unitPrice: string; // Prisma Decimal -> JSON string
}

export interface Order {
  id: string;
  userId: string;
  total: string; // Prisma Decimal -> JSON string
  createdAt: string;
  items: OrderItem[];
}

export interface Recommendation {
  productId: string;
  name: string;
  store: StoreRef;
  score: number;
}
