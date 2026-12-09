import { z } from 'zod'

// Empty form fields arrive as '' and should mean "not provided", not 0
const blank = (v: unknown) => (v === '' || v == null ? undefined : v)

export const listingSchema = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().max(4000).optional(),
  property_type: z.enum(['apartment', 'house', 'condominium', 'villa', 'studio', 'room', 'commercial']),
  price_monthly: z.coerce.number().positive(),
  deposit: z.preprocess(blank, z.coerce.number().min(0).optional()),
  bedrooms: z.preprocess(blank, z.coerce.number().int().min(0).max(20).optional()),
  bathrooms: z.preprocess(blank, z.coerce.number().int().min(0).max(20).optional()),
  city: z.string().default('Addis Ababa'),
  sub_city: z.string().optional(),
  neighborhood: z.string().optional(),
  address: z.string().optional(),
  lat: z.preprocess(blank, z.coerce.number().min(-90).max(90).optional()),
  lng: z.preprocess(blank, z.coerce.number().min(-180).max(180).optional()),
}).refine((value) => (value.lat === undefined) === (value.lng === undefined), {
  message: 'Provide both latitude and longitude.', path: ['lat'],
})
