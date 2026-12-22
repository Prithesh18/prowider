'use client';
import { useState } from 'react';

const empty = { name: '', mobile: '', city: '', serviceId: '1', description: '' };

export default function RequestService() {
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [sending, setSending] = useState(false);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSending(true);
    setMessage(null);
    setErrors({});
    try {
      const response = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrors(data.errors ?? {});
        setMessage({ type: 'error', text: data.error });
      } else {
        setForm(empty);
        setMessage({ type: 'success', text: `Thank you! Your enquiry #${data.leadId} has been received.` });
      }
    } catch {
      setMessage({ type: 'error', text: 'Network error. Please try again.' });
    } finally {
      setSending(false);
    }
  }

  const field = (name, label, props = {}) => (
    <label>
      {label}
      <input name={name} value={form[name]} onChange={change} required {...props} />
      {errors[name] && <span className="error">{errors[name]}</span>}
    </label>
  );

  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>Request a service</h1>
      {field('name', 'Customer name', { maxLength: 100 })}
      {field('mobile', 'Mobile number', { inputMode: 'numeric', pattern: '\\d{10}', maxLength: 10, title: '10 digits' })}
      {field('city', 'City', { maxLength: 100 })}
      <label>
        Service type
        <select name="serviceId" value={form.serviceId} onChange={change}>
          <option value="1">Service 1</option>
          <option value="2">Service 2</option>
          <option value="3">Service 3</option>
        </select>
      </label>
      <label>
        Description of the requirement
        <textarea name="description" rows="4" value={form.description} onChange={change} required minLength={5} maxLength={1000} />
        {errors.description && <span className="error">{errors.description}</span>}
      </label>
      <button disabled={sending}>{sending ? 'Submitting…' : 'Submit'}</button>
      {message && <p className={message.type}>{message.text}</p>}
    </form>
  );
}
