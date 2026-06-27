import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth, requireRole, optionalAuth } from '../auth/middleware.js';
import { hasPurchased } from './eligibility.js';

const router = Router();

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().min(1).max(2000),
});

type ReviewRow = {
  id: string; userId: string; rating: number; body: string;
  createdAt: Date; updatedAt: Date; user: { name: string };
};

function toView(r: ReviewRow) {
  return { id: r.id, rating: r.rating, body: r.body, author: r.user.name, createdAt: r.createdAt, updatedAt: r.updatedAt };
}

router.get('/products/:id/reviews', optionalAuth, async (req, res) => {
  const productId = req.params.id;
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) return res.status(404).json({ error: 'product not found' });
  const reviews = await prisma.review.findMany({
    where: { productId },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  const count = reviews.length;
  const average = count ? reviews.reduce((s, r) => s + r.rating, 0) / count : null;

  let viewer: { canReview: boolean; myReviewId: string | null } | undefined;
  if (req.user) {
    const mine = reviews.find((r) => r.userId === req.user!.sub);
    const eligible =
      req.user.role === 'CUSTOMER' && !mine && (await hasPurchased(req.user.sub, productId));
    viewer = { canReview: eligible, myReviewId: mine?.id ?? null };
  }

  res.json({ average, count, reviews: reviews.map(toView), viewer });
});

router.post('/products/:id/reviews', requireAuth, requireRole('CUSTOMER'), async (req, res) => {
  const productId = req.params.id;
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) return res.status(404).json({ error: 'product not found' });

  if (!(await hasPurchased(req.user!.sub, productId))) {
    return res.status(403).json({ error: 'must purchase before reviewing' });
  }

  try {
    const review = await prisma.review.create({
      data: { productId, userId: req.user!.sub, rating: parsed.data.rating, body: parsed.data.body },
      include: { user: { select: { name: true } } },
    });
    res.status(201).json(toView(review));
  } catch (err) {
    // Race backstop: concurrent duplicate submit hits the unique index → map to 409.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return res.status(409).json({ error: 'already reviewed' });
    }
    throw err;
  }
});

const patchSchema = reviewSchema.partial();

router.patch('/reviews/:reviewId', requireAuth, async (req, res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  if (parsed.data.rating === undefined && parsed.data.body === undefined) {
    return res.status(400).json({ error: 'at least one of rating or body must be provided' });
  }

  const review = await prisma.review.findUnique({ where: { id: req.params.reviewId } });
  if (!review) return res.status(404).json({ error: 'review not found' });
  if (review.userId !== req.user!.sub) return res.status(403).json({ error: 'not your review' });

  const updated = await prisma.review.update({
    where: { id: review.id },
    data: { rating: parsed.data.rating ?? review.rating, body: parsed.data.body ?? review.body },
    include: { user: { select: { name: true } } },
  });
  res.json(toView(updated));
});

router.delete('/reviews/:reviewId', requireAuth, async (req, res) => {
  const review = await prisma.review.findUnique({ where: { id: req.params.reviewId } });
  if (!review) return res.status(404).json({ error: 'review not found' });
  const isAuthor = review.userId === req.user!.sub;
  const isAdmin = req.user!.role === 'ADMIN';
  if (!isAuthor && !isAdmin) return res.status(403).json({ error: 'forbidden' });
  await prisma.review.delete({ where: { id: review.id } });
  res.status(204).end();
});

export default router;
