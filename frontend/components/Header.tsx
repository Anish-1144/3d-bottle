'use client';

import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import { ShoppingCart, LogOut, Package, ArrowLeft } from 'lucide-react';
import { useAuthStore, useCartStore } from '@/lib/store';
import Image from 'next/image';
import ThemeToggle from './ThemeToggle';

export default function Header() {
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const { items } = useCartStore();
  const cartItemCount = items.length;
  const [mounted, setMounted] = useState(false);

  // Prevent hydration mismatch by only rendering user-dependent UI after mount
  useEffect(() => {
    setMounted(true);
  }, []);

  const handleLogout = () => {
    logout();
    router.push('/');
  };

  return (
    <header className="bg-theme border-theme border-b px-4 py-2 transition-all shadow-md" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border-color)', boxShadow: '0 2px 4px -1px rgba(0, 0, 0, 0.1)' }}>
      <div className="flex items-center justify-between">
        {/* Logo */}
        <div className="flex items-center gap-4">
          <Image
            src="/logo.jpg"
            alt="Emerald Water Logo"
            width={150}
            height={70}
            className="rounded-lg"
          />
          {/* <h1 className="text-xl font-semibold text-theme transition-colors" style={{ color: 'var(--text-primary)' }}>Emerald Water</h1> */}
        </div>

        {/* Right side actions */}
        <div className="flex items-center gap-4">
          {/* Back/Home Button */}
          <div className="relative group">
            <button
              onClick={() => router.push('/')}
              className="p-2 rounded-lg border transition-colors"
              style={{
                backgroundColor: 'var(--card-bg)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--card-bg)';
                e.currentTarget.style.opacity = '0.8';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--card-bg)';
                e.currentTarget.style.opacity = '1';
              }}
              title="Back to Home"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span
              className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] opacity-0 transition-opacity group-hover:opacity-100"
              style={{
                backgroundColor: 'var(--card-bg)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              Home
            </span>
          </div>

          {/* Theme Toggle */}
          <div className="relative group">
            <ThemeToggle />
            <span
              className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] opacity-0 transition-opacity group-hover:opacity-100"
              style={{
                backgroundColor: 'var(--card-bg)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              Theme
            </span>
          </div>

          {/* My Orders Button */}
          <div className="relative group">
            <button
              onClick={() => router.push('/orders')}
              className="p-2 rounded-lg border transition-colors"
              style={{
                backgroundColor: 'var(--card-bg)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--card-bg)';
                e.currentTarget.style.opacity = '0.8';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--card-bg)';
                e.currentTarget.style.opacity = '1';
              }}
              title="My Orders"
            >
              <Package className="w-5 h-5" />
            </button>
            <span
              className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] opacity-0 transition-opacity group-hover:opacity-100"
              style={{
                backgroundColor: 'var(--card-bg)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              My Orders
            </span>
          </div>

          {/* Cart Button */}
          <div className="relative group">
            <button
              onClick={() => router.push('/cart')}
              className="relative p-2 rounded-lg border transition-colors"
              style={{ 
                backgroundColor: 'var(--card-bg)', 
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--card-bg)';
                e.currentTarget.style.opacity = '0.8';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--card-bg)';
                e.currentTarget.style.opacity = '1';
              }}
              title="Shopping Cart"
            >
              <ShoppingCart className="w-5 h-5" />
              {cartItemCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-[#4DB64F] text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
                  {cartItemCount}
                </span>
              )}
            </button>
            <span
              className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] opacity-0 transition-opacity group-hover:opacity-100"
              style={{
                backgroundColor: 'var(--card-bg)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              Cart
            </span>
          </div>

          {/* Logout Button - Only show if logged in and mounted (prevents hydration mismatch) */}
          {mounted && user && (
            <div className="relative group">
              <button
                onClick={handleLogout}
                className="p-2 rounded-lg border transition-colors"
                style={{ 
                  backgroundColor: 'var(--card-bg)', 
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--card-bg)';
                  e.currentTarget.style.opacity = '0.8';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--card-bg)';
                  e.currentTarget.style.opacity = '1';
                }}
                title="Logout"
              >
                <LogOut className="w-5 h-5" />
              </button>
              <span
                className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] opacity-0 transition-opacity group-hover:opacity-100"
                style={{
                  backgroundColor: 'var(--card-bg)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              >
                Logout
              </span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

