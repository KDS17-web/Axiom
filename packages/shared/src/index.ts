import { z } from 'zod';
export const envSchema=z.object({DATABASE_URL:z.string().url(),API_PORT:z.coerce.number().int().positive().default(8080),SESSION_SECRET:z.string().min(32),GOOGLE_CLIENT_ID:z.string().optional(),GOOGLE_CLIENT_SECRET:z.string().optional(),STRIPE_SECRET_KEY:z.string().min(1),STRIPE_WEBHOOK_SECRET:z.string().min(1),STRIPE_PRICE_PRO:z.string().min(1),STRIPE_PRICE_PLUS:z.string().min(1),WEB_ORIGIN:z.string().url()});
export type Env=z.infer<typeof envSchema>; export const parseEnv=(input:Record<string,unknown>=process.env):Env=>envSchema.parse(input);
export const userSchema=z.object({id:z.string().uuid(),email:z.string().email(),name:z.string().nullable()});
export const orgSchema=z.object({id:z.string().uuid(),name:z.string().min(1)});
export const subscriptionSchema=z.object({plan:z.enum(['free','pro','plus']),status:z.string(),trialEndsAt:z.string().datetime().nullable(),currentPeriodEnd:z.string().datetime().nullable()});
export const authInputSchema=z.object({email:z.string().trim().toLowerCase().email(),password:z.string().min(10).max(128),name:z.string().trim().min(1).max(120).optional()});
export type User=z.infer<typeof userSchema>; export type Org=z.infer<typeof orgSchema>; export type Subscription=z.infer<typeof subscriptionSchema>; export type AuthInput=z.infer<typeof authInputSchema>;
