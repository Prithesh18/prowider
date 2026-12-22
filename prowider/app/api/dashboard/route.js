import { query, CURRENT_PERIOD } from '@/lib/db';

export const dynamic = 'force-dynamic';
const PAGE_SIZE = 5;

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const search = (params.get('search') ?? '').trim().slice(0, 100).replace(/[\\%_]/g, '\\$&');
  const service = [1, 2, 3].includes(Number(params.get('service'))) ? Number(params.get('service')) : null;
  // pages=2,1,1,... -> page number for providers 1..8
  const given = (params.get('pages') ?? '').split(',');
  const pages = Array.from({ length: 8 }, (_, i) => Math.min(100000, Math.max(1, parseInt(given[i], 10) || 1)));

  const [providers, leads] = await Promise.all([
    query(
      `SELECT p.id, p.name, p.active, p.subscription_active, p.monthly_quota,
         CASE WHEN p.quota_period = ${CURRENT_PERIOD} THEN p.remaining_quota ELSE p.monthly_quota END AS remaining_quota,
         (SELECT count(*)::int FROM lead_assignments a WHERE a.provider_id = p.id) AS total_leads,
         (SELECT string_agg(s.name, ', ' ORDER BY s.id) FROM provider_services ps
            JOIN services s ON s.id = ps.service_id WHERE ps.provider_id = p.id) AS services
       FROM providers p ORDER BY p.id`
    ),
    query(
      `WITH matched AS (
         SELECT a.provider_id, l.id, l.customer_name, l.mobile, l.city, s.name AS service,
           l.description, a.assigned_at,
           row_number() OVER (PARTITION BY a.provider_id ORDER BY a.id DESC)::int AS row_no,
           count(*) OVER (PARTITION BY a.provider_id)::int AS matched_count
         FROM lead_assignments a
         JOIN leads l ON l.id = a.lead_id
         JOIN services s ON s.id = l.service_id
         WHERE ($1 = '' OR l.customer_name ILIKE '%' || $1 || '%' OR l.mobile ILIKE '%' || $1 || '%'
                OR l.city ILIKE '%' || $1 || '%' OR l.description ILIKE '%' || $1 || '%')
           AND ($2::int IS NULL OR l.service_id = $2)
       )
       SELECT * FROM matched
       WHERE row_no > (($3::int[])[provider_id] - 1) * $4::int
         AND row_no <= ($3::int[])[provider_id] * $4::int
       ORDER BY provider_id, row_no`,
      [search, service, pages, PAGE_SIZE]
    ),
  ]);

  return Response.json({
    pageSize: PAGE_SIZE,
    providers: providers.rows.map((p) => {
      const own = leads.rows.filter((l) => l.provider_id === p.id);
      return { ...p, leads: own, matched: own[0]?.matched_count ?? 0 };
    }),
  });
}
