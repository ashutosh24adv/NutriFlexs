'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';

export default function RecoveryForm({ mode }: { mode: 'forgot' | 'reset' }) {
  const reset = mode === 'reset';
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  useEffect(() => { setEmail(new URLSearchParams(location.search).get('email') || ''); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (reset && fields.get('newPassword') !== fields.get('confirmPassword')) {
      setMessage('Passwords must match.');
      return;
    }
    if (reset) fields.set('token', new URLSearchParams(location.search).get('token') || '');
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/' + mode + '-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(fields)),
      });
      const data = await response.json();
      setMessage(data.success ? data.message : data.error || 'Please try again.');
    } catch {
      setMessage('Unable to connect. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="mx-auto max-w-md px-6 py-24">
    <h1 className="text-3xl font-bold">{reset ? 'Choose a new password' : 'Recover your account'}</h1>
    <form onSubmit={submit} className="my-6 grid gap-5">
      {reset ? ['newPassword', 'confirmPassword'].map(name =>
        <label key={name}>{name === 'newPassword' ? 'New password (8 or more characters)' : 'Confirm password'}
          <input className="mt-2 w-full rounded-xl border p-3" required name={name} type="password"
            minLength={8} maxLength={128} autoComplete="new-password" />
        </label>) :
        <label>Email address<input className="mt-2 w-full rounded-xl border p-3" required name="email"
          autoComplete="email" type="email" value={email} onChange={event => setEmail(event.target.value)} /></label>}
      <button disabled={busy} className="rounded-xl bg-green-800 p-3 font-semibold text-white">
        {busy ? 'Please wait...' : reset ? 'Reset password' : 'Send reset link'}
      </button>
      <p role="status">{message}</p>
    </form>
    <Link className="underline" href="/login">Back to sign in</Link>
  </main>;
}
