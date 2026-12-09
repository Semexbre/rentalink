import type { MetadataRoute } from 'next'
import { createClient } from '@supabase/supabase-js'

// Database-backed URLs are generated at request time, not during deployment.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!)
  const { data, error } = await supabase.from('listings').select('id, updated_at').eq('status', 'published').limit(5000)
  if (error) throw new Error('Could not load sitemap listings.')

  return [
    { url: site, changeFrequency: 'daily', priority: 1 },
    { url: `${site}/listings`, changeFrequency: 'hourly', priority: 0.9 },
    ...(data ?? []).map((l) => ({
      url: `${site}/listings/${l.id}`,
      lastModified: l.updated_at,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ]
}
