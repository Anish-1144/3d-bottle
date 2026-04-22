import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-4" style={{ backgroundColor: 'var(--background)' }}>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--text-primary)' }}>404</h1>
      <p className="text-lg" style={{ color: 'var(--text-muted)' }}>Page not found</p>
      <Link
        href="/"
        className="px-4 py-2 rounded-lg font-medium text-white"
        style={{ backgroundColor: '#4DB64F' }}
      >
        Back to Home
      </Link>
    </div>
  );
}
