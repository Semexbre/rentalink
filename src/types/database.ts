// Generate with: npx supabase gen types typescript
// --project-id YOUR_PROJECT_ID > src/types/database.ts
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];
