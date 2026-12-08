import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'

/**
 * Use at the top of an API route that only admins may call.
 *
 *   const guard = await requireAdmin()
 *   if (guard instanceof NextResponse) return guard
 *
 * Returns the signed-in admin's user, or a 401/403 response to send back.
 */
export async function requireAdmin() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  return { user }
}
