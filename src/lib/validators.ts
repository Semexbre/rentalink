import { z } from 'zod'

const optionalNumber = (schema: z.ZodType<number>) =>
  z.preprocess((value) => value === '' || value === null ? undefined : value, schema.optional())

export const listingSchema = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().max(4000).optional(),
  property_type: z.enum(['apartment', 'house', 'condominium', 'villa', 'studio', 'room', 'commercial']),
  price_monthly: z.coerce.number().positive(),
  deposit: optionalNumber(z.coerce.number().min(0)),
  bedrooms: optionalNumber(z.coerce.number().int().min(0).max(20)),
  bathrooms: optionalNumber(z.coerce.number().int().min(0).max(20)),
  city: z.string().default('Addis Ababa'),
  sub_city: z.string().optional(),
  neighborhood: z.string().optional(),
  address: z.string().optional(),
})
