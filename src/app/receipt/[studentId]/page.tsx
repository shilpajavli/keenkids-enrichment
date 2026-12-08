export const dynamic = 'force-dynamic'

import { createAdminClient, createServerClient } from '@/lib/supabase-server'
import { notFound, redirect } from 'next/navigation'
import PrintTrigger from './PrintTrigger'

// Who signs every receipt electronically (so families can download and submit it themselves).
const SIGNER_NAME = 'Shilpa Sumathikumar'
const SIGNER_TITLE = 'Co-Owner'

// What we tell FSA / dependent-care administrators the service is.
const SERVICE_TYPE = 'After-school care'
const SERVICE_DESCRIPTION = 'Supervised after-school child care program (homework support, STEAM activities, outdoor play)'

// Program is worked out from the amount paid (monthly rates, and the prorated December 2026 rates).
const PROGRAM_BY_AMOUNT: Record<number, string> = {
  69900: '5-Day program',
  59000: '4-Day program',
  45000: '3-Day program',
  22000: '1-Day program',
  49000: '5-Day program (prorated)',
  44000: '4-Day program (prorated)',
  32000: '3-Day program (prorated)',
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "September 2026" → "Sep 1 – Sep 30, 2026". Returns null if the label isn't a month. */
function servicePeriod(label: string | null | undefined): string | null {
  const m = /^([A-Za-z]+)\s+(\d{4})$/.exec(String(label ?? '').trim())
  if (!m) return null
  const month = MONTHS.findIndex(n => n.toLowerCase() === m[1].toLowerCase())
  if (month < 0) return null
  const year = Number(m[2])
  const last = new Date(year, month + 1, 0).getDate()
  const short = MONTHS[month].slice(0, 3)
  return `${short} 1 – ${short} ${last}, ${year}`
}

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ studentId: string }>
  searchParams: Promise<{ year?: string }>
}) {
  const { studentId } = await params
  const { year } = await searchParams

  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()

  const [{ data: profile }, { data: student }] = await Promise.all([
    admin.from('profiles').select('role').eq('id', user.id).single(),
    admin
      .from('students')
      .select('id, full_name, grade, date_of_birth, parent_id, parent2_id, school:schools(name), program:programs(name), parent:profiles!parent_id(full_name, email)')
      .eq('id', studentId)
      .single(),
  ])

  if (!student) notFound()

  // Parents may only see receipts for their own children; staff may see all.
  const isStaff = profile?.role === 'admin' || profile?.role === 'teacher'
  const isOwnChild = student.parent_id === user.id || student.parent2_id === user.id
  if (!isStaff && !isOwnChild) notFound()

  const { data: allPayments } = await admin
    .from('payments')
    .select('*')
    .eq('student_id', studentId)
    .in('status', ['paid', 'refunded'])
    .order('paid_at', { ascending: true })

  // Optional ?year=2026 — FSA claims are usually filed per calendar year.
  const payments = (allPayments ?? []).filter((p: any) => {
    if (!year) return true
    const periodYear = /(\d{4})$/.exec(String(p.period ?? ''))?.[1]
    const paidYear = p.paid_at ? String(new Date(p.paid_at).getFullYear()) : null
    return (periodYear ?? paidYear) === year
  })

  const totalPaid = payments.reduce((s: number, p: any) => s + (p.status === 'paid' ? p.amount_cents : 0), 0)
  const totalRefunded = payments.reduce((s: number, p: any) => s + (p.status === 'refunded' ? (p.refund_amount_cents ?? p.amount_cents) : 0), 0)

  const parent = (student as any).parent
  const payerName: string =
    parent?.full_name ||
    payments.find((p: any) => p.customer_name)?.customer_name ||
    ''

  const gradeLabel = (g: number) => g === 0 ? 'Kindergarten' : `Grade ${g}`
  const fmt = (cents: number) => `$${(cents / 100).toFixed(2)}`
  const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  const fmtLongDate = (d: string) => new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  // Older records store the $100 enrollment fee as "tuition" with period "Enrollment Fee", null or a month.
  const isEnrollmentFee = (p: any) =>
    p.payment_type === 'enrollment' || p.period === 'Enrollment Fee' || p.amount_cents === 10000
  const describe = (p: any) => {
    if (isEnrollmentFee(p)) return 'Registration / materials fee'
    const program = PROGRAM_BY_AMOUNT[p.amount_cents]
    if (program) return `${SERVICE_TYPE} — ${program}`
    // Any other amount is a partial month (e.g. a student who started mid-month).
    return `${SERVICE_TYPE} — partial month (prorated)`
  }

  const label = { fontSize: 11, fontFamily: 'Arial, sans-serif', textTransform: 'uppercase' as const, letterSpacing: 1.5, color: '#8A8580', marginBottom: 6 }
  const small = { fontSize: 13, fontFamily: 'Arial, sans-serif', color: '#4A4640', lineHeight: 1.6 }

  return (
    <>
      <PrintTrigger />
      <style>{`
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: Georgia, 'Times New Roman', serif; color: #1A1814; background: white; }
        .receipt { padding: 48px; max-width: 720px; margin: 0 auto; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-family: Arial, sans-serif; font-size: 13px; }
        th { text-align: left; padding: 8px 10px; background: #F5F0E8; color: #4A4640; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; }
        td { padding: 10px; border-bottom: 1px solid #EDE8E0; vertical-align: top; }
        tr:last-child td { border-bottom: none; }
        .two { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 28px; }
        @media print { @page { margin: 0.5in; } }
      `}</style>
      <div className="receipt">
        {/* Header — provider */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32, paddingBottom: 24, borderBottom: '2px solid #1A1814' }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>KeenKids Enrichment</div>
            <div style={{ fontSize: 12, color: '#8A8580', marginTop: 3, fontFamily: 'Arial, sans-serif' }}>After School Enrichment Program</div>
            <div style={{ fontSize: 11, color: '#8A8580', marginTop: 6, fontFamily: 'Arial, sans-serif', lineHeight: 1.6 }}>
              867 Del Rio Ct, Milpitas, CA 95035<br />
              (408) 658-8524 · (408) 306-5963<br />
              Tax ID (EIN): 41-4833887
            </div>
          </div>
          <div style={{ textAlign: 'right', fontFamily: 'Arial, sans-serif' }}>
            <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 2, color: '#8A8580' }}>Receipt for Dependent Care</div>
            <div style={{ fontSize: 13, color: '#4A4640', marginTop: 4 }}>Issued {fmtLongDate(new Date().toISOString())}</div>
            {year && <div style={{ fontSize: 13, color: '#4A4640', marginTop: 2 }}>Tax year {year}</div>}
          </div>
        </div>

        {/* Who */}
        <div className="two">
          <div>
            <div style={label}>Paid by (parent / guardian)</div>
            <div style={{ fontSize: 17 }}>{payerName || '—'}</div>
            {parent?.email && <div style={small}>{parent.email}</div>}
          </div>
          <div>
            <div style={label}>Care provided for (dependent)</div>
            <div style={{ fontSize: 17 }}>{student.full_name}</div>
            <div style={small}>
              {gradeLabel(student.grade)}
              {student.date_of_birth ? ` · DOB ${fmtLongDate(student.date_of_birth)}` : ''}
            </div>
          </div>
        </div>

        {/* What */}
        <div style={{ marginBottom: 28 }}>
          <div style={label}>Type of service</div>
          <div style={{ fontSize: 15 }}>{SERVICE_TYPE}</div>
          <div style={small}>
            {SERVICE_DESCRIPTION}
            {(student.school as any)?.name ? ` at ${(student.school as any).name}` : ''}
            {(student.program as any)?.name ? ` (${(student.program as any).name} program)` : ''}
          </div>
        </div>

        {/* Payments table */}
        <table>
          <thead>
            <tr>
              <th>Dates of service</th>
              <th>Service</th>
              <th>Date paid</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {payments.length === 0 && (
              <tr><td colSpan={4} style={{ textAlign: 'center', color: '#8A8580' }}>No payments recorded{year ? ` for ${year}` : ''}.</td></tr>
            )}
            {payments.map((p: any) => (
              <tr key={p.id}>
                <td style={{ color: '#4A4640' }}>{isEnrollmentFee(p) ? '—' : (servicePeriod(p.period) ?? p.period ?? '—')}</td>
                <td>{describe(p)}{p.status === 'refunded' ? ' — refunded' : ''}</td>
                <td style={{ color: '#4A4640' }}>{p.paid_at ? fmtDate(p.paid_at) : p.due_date ? fmtDate(p.due_date) : '—'}</td>
                <td style={{ textAlign: 'right', color: p.status === 'refunded' ? '#7C3AED' : undefined }}>
                  {p.status === 'refunded' ? `−${fmt(p.refund_amount_cents ?? p.amount_cents)}` : fmt(p.amount_cents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <div style={{ borderTop: '2px solid #1A1814', paddingTop: 16, fontFamily: 'Arial, sans-serif' }}>
          {totalRefunded > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 10px', fontSize: 13, color: '#4A4640' }}>
              <span>Total paid</span><span>{fmt(totalPaid)}</span>
            </div>
          )}
          {totalRefunded > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 10px', fontSize: 13, color: '#7C3AED' }}>
              <span>Total refunded</span><span>−{fmt(totalRefunded)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', fontSize: 15, fontWeight: 'bold', marginTop: 8, borderTop: '1px solid #EDE8E0' }}>
            <span>Total paid for care</span><span>{fmt(totalPaid - totalRefunded)}</span>
          </div>
        </div>

        {/* Provider certification */}
        <div style={{ marginTop: 40, ...small }}>
          I certify that KeenKids Enrichment provided the {SERVICE_TYPE.toLowerCase()} services listed above
          for {student.full_name} on the dates shown, and that the amounts above were paid in full.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 32, marginTop: 32, alignItems: 'end' }}>
          <div>
            <div style={{ fontFamily: "'Brush Script MT', 'Segoe Script', cursive", fontSize: 26, color: '#1A1814', marginBottom: 2 }}>
              {SIGNER_NAME}
            </div>
            <div style={{ borderTop: '1px solid #1A1814', paddingTop: 6, fontFamily: 'Arial, sans-serif', fontSize: 11, color: '#4A4640' }}>
              Signed electronically by {SIGNER_NAME}, {SIGNER_TITLE}, KeenKids Enrichment
            </div>
          </div>
          <div>
            <div style={{ fontFamily: 'Arial, sans-serif', fontSize: 13, color: '#1A1814', marginBottom: 6 }}>
              {fmtLongDate(new Date().toISOString())}
            </div>
            <div style={{ borderTop: '1px solid #1A1814', paddingTop: 6, fontFamily: 'Arial, sans-serif', fontSize: 11, color: '#4A4640' }}>
              Date
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ marginTop: 48, paddingTop: 16, borderTop: '1px solid #EDE8E0', fontFamily: 'Arial, sans-serif', fontSize: 11, color: '#8A8580', textAlign: 'center' }}>
          Thank you for being part of KeenKids Enrichment · keenkidsenrichment@gmail.com
        </div>
      </div>
    </>
  )
}
