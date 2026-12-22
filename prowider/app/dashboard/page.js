'use client';
import { useEffect, useState } from 'react';

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [service, setService] = useState('');
  const [pages, setPages] = useState(Array(8).fill(1));
  const [error, setError] = useState('');

  // Poll every 3 seconds so new leads and quotas appear without a refresh.
  useEffect(() => {
    let cancelled = false;
    let timer;
    async function load() {
      try {
        const params = new URLSearchParams({ search, service, pages: pages.join(',') });
        const response = await fetch(`/api/dashboard?${params}`, { cache: 'no-store' });
        if (!response.ok) throw new Error();
        const json = await response.json();
        if (!cancelled) { setData(json); setError(''); }
      } catch {
        if (!cancelled) setError('Could not load data. Retrying…');
      }
      if (!cancelled) timer = setTimeout(load, 3000);
    }
    load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search, service, pages]);

  const resetPages = () => setPages(Array(8).fill(1));
  const goTo = (index, page) => setPages(pages.map((p, i) => (i === index ? page : p)));

  return (
    <>
      <h1>Provider dashboard</h1>
      <div className="row">
        <input placeholder="Search name, mobile, city or description" value={search}
          onChange={(e) => { setSearch(e.target.value); resetPages(); }} />
        <select value={service} onChange={(e) => { setService(e.target.value); resetPages(); }}>
          <option value="">All services</option>
          <option value="1">Service 1</option>
          <option value="2">Service 2</option>
          <option value="3">Service 3</option>
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      {!data ? <p>Loading…</p> : (
        <div className="grid">
          {data.providers.map((p, index) => {
            const totalPages = Math.max(1, Math.ceil(p.matched / data.pageSize));
            return (
              <section className="card" key={p.id}>
                <h2>{p.name}</h2>
                <p className="muted">
                  {p.services} · {p.active ? 'Active' : 'Inactive'}
                  {p.subscription_active && ' · Subscribed'}
                </p>
                <p>
                  Quota <b>{p.monthly_quota}</b> · Total received <b>{p.total_leads}</b> · Remaining <b>{p.remaining_quota}</b>
                </p>
                {p.leads.length === 0 && <p className="muted">No leads to show.</p>}
                {p.leads.map((lead) => (
                  <div className="lead" key={lead.id}>
                    <b>{lead.customer_name}</b> · {lead.mobile} · {lead.city}
                    <div>{lead.service}: {lead.description}</div>
                    <div className="muted">{new Date(lead.assigned_at).toLocaleString('en-IN')}</div>
                  </div>
                ))}
                {(totalPages > 1 || pages[index] > 1) && (
                  <div className="row">
                    <button disabled={pages[index] <= 1} onClick={() => goTo(index, pages[index] - 1)}>Previous</button>
                    <span>Page {pages[index]} of {totalPages}</span>
                    <button disabled={pages[index] >= totalPages} onClick={() => goTo(index, pages[index] + 1)}>Next</button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
