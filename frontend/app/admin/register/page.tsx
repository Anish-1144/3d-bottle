'use client';

import { useState, useEffect } from 'react';
import { useRouter, notFound } from 'next/navigation';
import Link from 'next/link';
import { adminAPI } from '@/lib/api';

export default function AdminRegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [checking, setChecking] = useState(true);
  const [registrationAllowed, setRegistrationAllowed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminAPI
      .canRegister()
      .then((res: { canRegister?: boolean }) => {
        if (!cancelled) {
          setRegistrationAllowed(!!res?.canRegister);
          setChecking(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRegistrationAllowed(false);
          setChecking(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--background)' }}>
        <div className="text-lg" style={{ color: 'var(--text-muted)' }}>Loading...</div>
      </div>
    );
  }

  if (!registrationAllowed) {
    notFound();
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await adminAPI.register(email, password, name || undefined);
      setSuccess('Admin account created. Redirecting to login...');
      setTimeout(() => router.push('/admin/login'), 2000);
    } catch (err: any) {
      const msg = err?.response?.message || err?.message || 'Registration failed.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--background)' }}>
      <div className="w-full max-w-md p-8 rounded-lg shadow-lg" style={{ backgroundColor: 'var(--card-bg)' }}>
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
            Create Admin Account
          </h1>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            First-time setup only. If an admin already exists, use the login page.
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-100 text-red-800 text-sm">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-4 p-3 rounded-lg bg-green-100 text-green-800 text-sm">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="name" className="block text-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
              Name (optional)
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-2 rounded-lg border"
              style={{
                backgroundColor: 'var(--background)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
              placeholder="Admin name"
            />
          </div>
          <div>
            <label htmlFor="email" className="block text-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-2 rounded-lg border"
              style={{
                backgroundColor: 'var(--background)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
              placeholder="admin@example.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={5}
              className="w-full px-4 py-2 rounded-lg border"
              style={{
                backgroundColor: 'var(--background)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
              placeholder="At least 5 characters"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-lg font-medium transition-colors"
            style={{
              backgroundColor: loading ? 'var(--text-muted)' : '#4DB64F',
              color: 'white',
            }}
          >
            {loading ? 'Creating...' : 'Create Admin'}
          </button>
        </form>

        <div className="mt-6 text-center space-y-2">
          <Link href="/admin/login" className="block text-sm" style={{ color: 'var(--text-muted)' }}>
            ← Back to Login
          </Link>
          <Link href="/" className="block text-sm" style={{ color: 'var(--text-muted)' }}>
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
