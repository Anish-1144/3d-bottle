'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AdminSidebar from '@/components/AdminSidebar';
import AdminHeader from '@/components/AdminHeader';
import { AdminSidebarProvider } from '@/components/AdminSidebarContext';
import { adminAPI } from '@/lib/api';
import { Tag, Plus, Pencil, Trash2, Check, X } from 'lucide-react';

type DiscountType = 'percent' | 'fixed' | 'waive_setup_fee';

interface Coupon {
  _id: string;
  code: string;
  description?: string;
  discount_type: DiscountType;
  value: number;
  min_order?: number;
  max_uses?: number | null;
  used_count: number;
  first_order_only: boolean;
  valid_from?: string | null;
  valid_until?: string | null;
  active: boolean;
  createdAt: string;
}

const DISCOUNT_TYPE_LABELS: Record<DiscountType, string> = {
  percent: 'Percentage off',
  fixed: 'Fixed amount off',
  waive_setup_fee: 'Waive setup fee (e.g. first order)',
};

export default function AdminCouponsPage() {
  const router = useRouter();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    code: '',
    description: '',
    discount_type: 'waive_setup_fee' as DiscountType,
    value: 0,
    min_order: 0,
    max_uses: '' as number | '',
    first_order_only: true,
    valid_from: '',
    valid_until: '',
    active: true,
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
    const adminToken = localStorage.getItem('adminToken');
    if (!adminToken) {
      router.push('/admin/login');
      return;
    }
    loadCoupons();
  }, [router]);

  const loadCoupons = async () => {
    setLoading(true);
    try {
      const data = await adminAPI.getCoupons();
      setCoupons(Array.isArray(data) ? data : []);
    } catch (err: any) {
      if (err.message?.includes('token') || err.message?.includes('unauthorized')) {
        router.push('/admin/login');
      } else {
        setError(err.message || 'Failed to load coupons');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await adminAPI.createCoupon({
        code: form.code.trim(),
        description: form.description.trim() || undefined,
        discount_type: form.discount_type,
        value: form.discount_type === 'waive_setup_fee' ? 0 : form.value,
        min_order: form.min_order || 0,
        max_uses: form.max_uses === '' ? null : Number(form.max_uses),
        first_order_only: form.first_order_only,
        valid_from: form.valid_from || null,
        valid_until: form.valid_until || null,
        active: form.active,
      });
      setForm({
        code: '',
        description: '',
        discount_type: 'waive_setup_fee',
        value: 0,
        min_order: 0,
        max_uses: '',
        first_order_only: true,
        valid_from: '',
        valid_until: '',
        active: true,
      });
      setShowForm(false);
      await loadCoupons();
    } catch (err: any) {
      setError(err.message || 'Failed to create coupon');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this coupon? This cannot be undone.')) return;
    try {
      await adminAPI.deleteCoupon(id);
      await loadCoupons();
    } catch (err: any) {
      setError(err.message || 'Failed to delete coupon');
    }
  };

  const formatDate = (d: string | null | undefined) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#ededed' }}>
        <div className="text-sm text-gray-700">Loading...</div>
      </div>
    );
  }

  return (
    <AdminSidebarProvider>
      <div className="flex h-screen overflow-hidden" style={{ backgroundColor: '#ededed' }}>
        <AdminSidebar />
        <div className="flex-1 flex flex-col overflow-hidden">
          <AdminHeader />
          <main className="flex-1 overflow-y-auto" style={{ backgroundColor: '#ededed' }}>
            <div className="p-4 sm:p-6 lg:p-8">
              <div className="max-w-6xl mx-auto" dir="ltr">
                <div className="flex flex-row justify-between items-center gap-3 mb-4 sm:mb-6">
                  <h1 className="text-lg sm:text-xl font-bold text-gray-800">Coupon Codes</h1>
                  <button
                    type="button"
                    onClick={() => setShowForm(!showForm)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-white text-xs sm:text-sm font-medium transition-colors shrink-0 w-auto min-w-0"
                    style={{ backgroundColor: '#22c55e' }}
                  >
                    <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="whitespace-nowrap">{showForm ? 'Cancel' : 'Create'}</span>
                  </button>
                </div>

                {error && (
                  <div className="mb-3 p-2.5 rounded-lg bg-red-100 text-red-800 text-xs">
                    {error}
                  </div>
                )}

                {showForm && (
                  <div className="mb-4 sm:mb-6 p-4 sm:p-6 rounded-xl border bg-white border-gray-200 shadow-sm">
                    <h2 className="text-sm sm:text-base font-semibold text-gray-800 mb-3">New coupon</h2>
                    <form onSubmit={handleCreate} className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Code *</label>
                          <input
                            type="text"
                            required
                            value={form.code}
                            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                            placeholder="e.g. FIRSTORDER"
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Discount type *</label>
                          <select
                            value={form.discount_type}
                            onChange={(e) => setForm({ ...form, discount_type: e.target.value as DiscountType })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                          >
                            {Object.entries(DISCOUNT_TYPE_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>{v}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {(form.discount_type === 'percent' || form.discount_type === 'fixed') && (
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">
                            {form.discount_type === 'percent' ? 'Percentage (0–100)' : 'Amount ($)'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={form.discount_type === 'percent' ? 100 : undefined}
                            step={form.discount_type === 'percent' ? 1 : 0.01}
                            value={form.value}
                            onChange={(e) => setForm({ ...form, value: parseFloat(e.target.value) || 0 })}
                            className="w-full max-w-xs px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Description (optional)</label>
                        <input
                          type="text"
                          value={form.description}
                          onChange={(e) => setForm({ ...form, description: e.target.value })}
                          placeholder="e.g. No setup fee for first order"
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Min order ($)</label>
                          <input
                            type="number"
                            min={0}
                            step={0.01}
                            value={form.min_order}
                            onChange={(e) => setForm({ ...form, min_order: parseFloat(e.target.value) || 0 })}
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Max uses (empty = unlimited)</label>
                          <input
                            type="number"
                            min={1}
                            value={form.max_uses}
                            onChange={(e) => setForm({ ...form, max_uses: e.target.value === '' ? '' : parseInt(e.target.value, 10) })}
                            placeholder="Unlimited"
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.first_order_only}
                            onChange={(e) => setForm({ ...form, first_order_only: e.target.checked })}
                            className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                          />
                          <span className="text-xs text-gray-700">First order only</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.active}
                            onChange={(e) => setForm({ ...form, active: e.target.checked })}
                            className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                          />
                          <span className="text-xs text-gray-700">Active</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Valid from (optional)</label>
                          <input
                            type="datetime-local"
                            value={form.valid_from}
                            onChange={(e) => setForm({ ...form, valid_from: e.target.value })}
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Valid until (optional)</label>
                          <input
                            type="datetime-local"
                            value={form.valid_until}
                            onChange={(e) => setForm({ ...form, valid_until: e.target.value })}
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                          />
                        </div>
                      </div>
                      <div className="flex gap-2 pt-2">
                        <button
                          type="submit"
                          disabled={saving}
                          className="px-3 py-2 text-sm rounded-lg text-white font-medium disabled:opacity-50"
                          style={{ backgroundColor: '#22c55e' }}
                        >
                          {saving ? 'Creating...' : 'Create'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowForm(false)}
                          className="px-3 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 font-medium hover:bg-gray-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                <div className="rounded-xl border bg-white border-gray-200 shadow-sm overflow-hidden overflow-x-auto">
                  {coupons.length === 0 ? (
                    <div className="p-6 sm:p-8 text-center text-gray-500">
                      <Tag className="w-8 h-8 sm:w-10 sm:h-10 mx-auto mb-2 opacity-50" />
                      <p className="text-xs sm:text-sm">No coupons yet. Create one to offer discounts.</p>
                    </div>
                  ) : (
                    <table className="w-full min-w-[520px]">
                      <thead>
                        <tr className="border-b border-gray-200 bg-gray-50">
                          <th className="text-left py-2 px-3 text-[10px] sm:text-xs font-semibold text-gray-700">Code</th>
                          <th className="text-left py-2 px-3 text-[10px] sm:text-xs font-semibold text-gray-700">Type</th>
                          <th className="text-left py-2 px-3 text-[10px] sm:text-xs font-semibold text-gray-700">Value</th>
                          <th className="text-left py-2 px-3 text-[10px] sm:text-xs font-semibold text-gray-700">Used</th>
                          <th className="text-left py-2 px-3 text-[10px] sm:text-xs font-semibold text-gray-700 hidden sm:table-cell">First order</th>
                          <th className="text-left py-2 px-3 text-[10px] sm:text-xs font-semibold text-gray-700 hidden md:table-cell">Valid</th>
                          <th className="text-left py-2 px-3 text-[10px] sm:text-xs font-semibold text-gray-700">Status</th>
                          <th className="text-right py-2 px-3 text-[10px] sm:text-xs font-semibold text-gray-700">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {coupons.map((c) => (
                          <tr key={c._id} className="border-b border-gray-100 hover:bg-gray-50/50">
                            <td className="py-2 px-3 font-mono text-xs font-medium text-gray-800">{c.code}</td>
                            <td className="py-2 px-3 text-xs text-gray-600">{DISCOUNT_TYPE_LABELS[c.discount_type]}</td>
                            <td className="py-2 px-3 text-xs text-gray-600">
                              {c.discount_type === 'percent' && `${c.value}%`}
                              {c.discount_type === 'fixed' && `$${c.value.toFixed(2)}`}
                              {c.discount_type === 'waive_setup_fee' && '—'}
                            </td>
                            <td className="py-2 px-3 text-xs text-gray-600">{c.used_count}{c.max_uses != null ? `/${c.max_uses}` : ''}</td>
                            <td className="py-2 px-3 hidden sm:table-cell">{c.first_order_only ? <Check className="w-4 h-4 text-green-600" /> : <X className="w-4 h-4 text-gray-300" />}</td>
                            <td className="py-2 px-3 text-xs text-gray-600 hidden md:table-cell">
                              {formatDate(c.valid_from)} → {formatDate(c.valid_until)}
                            </td>
                            <td className="py-2 px-3">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${c.active ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-600'}`}>
                                {c.active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleDelete(c._id)}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    </AdminSidebarProvider>
  );
}
