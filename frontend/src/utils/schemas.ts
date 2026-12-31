import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});
export type LoginForm = z.infer<typeof loginSchema>;

// Mirrors the backend rules (RegisterRequest). The server re-validates everything.
export const registerSchema = z.object({
  fullName: z.string().trim().min(1, 'Enter your full name').max(120, 'Use at most 120 characters'),
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address').max(255),
  password: z.string()
    .min(8, 'Use at least 8 characters')
    .max(72, 'Use at most 72 characters')
    .regex(/[A-Za-z]/, 'Include at least one letter')
    .regex(/\d/, 'Include at least one digit'),
  confirmPassword: z.string().min(1, 'Repeat your password'),
}).refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });
export type RegisterForm = z.infer<typeof registerSchema>;

export const shippingSchema = z.object({
  shippingName: z.string().trim().min(1, 'Enter the recipient’s name').max(120, 'Use at most 120 characters'),
  shippingAddress: z.string().trim().min(5, 'Enter the full delivery address').max(500, 'Use at most 500 characters'),
});
export type ShippingForm = z.infer<typeof shippingSchema>;

export const productSchema = z.object({
  sku: z.string().trim().min(1, 'Enter a SKU').max(40).regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, “.”, “_” or “-”'),
  name: z.string().trim().min(1, 'Enter a name').max(150),
  description: z.string().max(4000).optional(),
  category: z.string().trim().min(1, 'Enter a category').max(60),
  price: z.coerce.number({ invalid_type_error: 'Enter a price' }).min(0.01, 'Price must be at least 0.01').max(9999999999.99)
    .refine((v) => Math.round(v * 100) === v * 100 || Math.abs(Math.round(v * 100) - v * 100) < 1e-6, 'Use at most 2 decimal places'),
  initialStock: z.coerce.number().int('Whole units only').min(0, 'Cannot be negative').max(1000000).optional(),
});
export type ProductFormValues = z.infer<typeof productSchema>;

export const stockAdjustmentSchema = z.object({
  delta: z.coerce.number({ invalid_type_error: 'Enter a number' }).int('Whole units only')
    .refine((v) => v !== 0, 'Enter a change other than 0').refine((v) => Math.abs(v) <= 1000000, 'Too large'),
  reason: z.string().trim().min(1, 'Give a reason for the audit trail').max(255),
});
export type StockAdjustmentForm = z.infer<typeof stockAdjustmentSchema>;
