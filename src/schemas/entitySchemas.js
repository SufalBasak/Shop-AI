import { z } from 'zod';

export const productSchema = z.object({
  name: z.string().min(2, 'Product name is required'),
  sku: z.string().min(2, 'SKU is required'),
  barcode: z.string().optional().or(z.literal('')),
  category_id: z.string().optional().or(z.literal('')),
  brand: z.string().optional().or(z.literal('')),
  description: z.string().optional().or(z.literal('')),
  purchase_price: z.coerce.number().min(0, 'Purchase price must be 0 or more'),
  selling_price: z.coerce.number().min(0, 'Selling price must be 0 or more'),
  tax_percentage: z.coerce.number().min(0).max(100),
  unit: z.string().min(1, 'Unit is required'),
  min_stock: z.coerce.number().min(0),
  initial_stock: z.coerce.number().min(0).optional(),
});

export const supplierSchema = z.object({
  name: z.string().min(2, 'Contact name is required'),
  company_name: z.string().optional().or(z.literal('')),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().min(7, 'Phone number is required'),
  address: z.string().optional().or(z.literal('')),
  gstin: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});

export const customerSchema = z.object({
  full_name: z.string().min(2, 'Full name is required'),
  phone: z.string().min(7, 'Phone number is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  address: z.string().optional().or(z.literal('')),
  gstin: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});

export const expenseSchema = z.object({
  category: z.enum([
    'Rent',
    'Salary',
    'Electricity',
    'Internet',
    'Transportation',
    'Maintenance',
    'Marketing',
    'Other',
  ]),
  title: z.string().min(2, 'Expense title is required'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  expense_date: z.string().min(1, 'Date is required'),
  payment_method: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer', 'Other']),
  reference_number: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});

export const storeSchema = z.object({
  name: z.string().min(2, 'Store name is required'),
  code: z.string().min(2, 'Store code is required'),
  phone: z.string().optional().or(z.literal('')),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  address: z.string().optional().or(z.literal('')),
  city: z.string().optional().or(z.literal('')),
  state: z.string().optional().or(z.literal('')),
  country: z.string().default('India'),
  gstin: z.string().optional().or(z.literal('')),
  invoice_prefix: z.string().min(1).default('INV'),
});
