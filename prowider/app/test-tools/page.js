'use client';
import { useState } from 'react';

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randomLead = () => ({
  name: `Test ${pick(['Asha', 'Ravi', 'Meena', 'Kiran', 'Sunil'])}`,
  mobile: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
  city: pick(['Bengaluru', 'Mumbai', 'Chennai', 'Pune']),
  serviceId: pick([1, 2, 3]),
  description: 'Generated test enquiry',
});

export default function TestTools() {
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState(null);
  const [providerId, setProviderId] = useState('1');
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState(false);

  async function api(options = {}) {
    const response = await fetch('/api/test-tools', {
      ...options,
      headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }

  async function run(title, work) {
    setBusy(true);
    setOutput(`${title}…`);
    try {
      const result = await work();
      setStatus(await api());
      setOutput(`${title}\n${JSON.stringify(result, null, 2)}`);
    } catch (error) {
      setOutput(`${title} failed: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  const action = (name, label) => (
    <button disabled={busy} onClick={() => run(label, () => api({ method: 'POST', body: JSON.stringify({ action: name, providerId: Number(providerId) }) }))}>
      {label}
    </button>
  );

  // Fires all requests at the same time, like many customers at once.
  const generate = (count) => run(`Generate ${count} lead(s)`, async () => {
    const results = await Promise.all(Array.from({ length: count }, async () => {
      const response = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(randomLead()),
      });
      return (await response.json()).status ?? `HTTP ${response.status}`;
    }));
    return results.reduce((totals, r) => ({ ...totals, [r]: (totals[r] ?? 0) + 1 }), {});
  });

  if (!status) {
    return (
      <form className="card narrow" onSubmit={(e) => { e.preventDefault(); run('Unlock', async () => 'Unlocked'); }}>
        <h1>Test tools</h1>
        <label>
          Admin password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button disabled={busy}>Unlock</button>
        {output.includes('failed') && <p className="error">{output}</p>}
      </form>
    );
  }

  return (
    <>
      <h1>Test tools</h1>
      <div className="card">
        <h2>Leads</h2>
        <div className="row">
          {[1, 10, 20].map((n) => (
            <button key={n} disabled={busy} onClick={() => generate(n)}>
              {n === 1 ? 'Generate a test lead' : `Generate ${n} simultaneously`}
            </button>
          ))}
          {action('retry-allocations', 'Retry pending allocations')}
        </div>
        <h2>Payments</h2>
        <div className="row">
          <select value={providerId} onChange={(e) => setProviderId(e.target.value)}>
            {status.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {action('payment-success', 'Successful payment')}
          {action('payment-failed', 'Failed payment')}
          {action('payment-duplicate', 'Duplicate webhooks')}
          {action('payment-invalid-signature', 'Invalid signature')}
        </div>
        <h2>Failures</h2>
        <div className="row">
          {action('toggle-notification-failure', status.failNotifications ? 'Stop failing emails' : 'Make emails fail')}
          {action('retry-notifications', 'Retry notifications')}
          {action('toggle-provider', 'Activate / deactivate selected provider')}
          <button disabled={busy} onClick={() => window.confirm('Delete all leads and payments?') &&
            run('Reset data', () => api({ method: 'POST', body: JSON.stringify({ action: 'reset-data' }) }))}>
            Reset all data
          </button>
        </div>
        {output && <pre>{output}</pre>}
      </div>

      <div className="card">
        <h2>Provider quotas</h2>
        <table>
          <thead><tr><th>Provider</th><th>Remaining</th><th>Active</th><th>Subscribed</th></tr></thead>
          <tbody>
            {status.providers.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td><td>{p.remaining_quota} / {p.monthly_quota}</td>
                <td>{p.active ? 'Yes' : 'No'}</td><td>{p.subscription_active ? 'Yes' : 'No'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <List title="Pending lead allocations" rows={status.pendingLeads} />
      <List title="Failed or unsent notifications" rows={status.unsentNotifications} />
      <List title="Payment event history (latest 20)" rows={status.paymentEvents} />
    </>
  );
}

function List({ title, rows }) {
  return (
    <div className="card">
      <h2>{title} ({rows.length})</h2>
      {rows.length === 0 ? <p className="muted">None</p> : (
        <table>
          <thead><tr>{Object.keys(rows[0]).map((k) => <th key={k}>{k.replaceAll('_', ' ')}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, i) => <tr key={i}>{Object.values(row).map((v, j) => <td key={j}>{String(v ?? '')}</td>)}</tr>)}
          </tbody>
        </table>
      )}
    </div>
  );
}
