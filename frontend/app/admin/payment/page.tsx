'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AdminSidebar from '@/components/AdminSidebar';
import AdminHeader from '@/components/AdminHeader';
import { AdminSidebarProvider } from '@/components/AdminSidebarContext';
import { adminAPI } from '@/lib/api';
import { CreditCard, CheckCircle, XCircle, Clock, DollarSign, ChevronLeft, ChevronRight } from 'lucide-react';

const PAYMENTS_PER_PAGE = 10;

export default function AdminPaymentPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'success' | 'pending' | 'failed'>('all');
  const [paymentPage, setPaymentPage] = useState(1);

  useEffect(() => {
    // Force light theme for admin dashboard
    if (typeof window !== 'undefined') {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }

    // Check if admin is logged in
    if (typeof window !== 'undefined') {
      const adminToken = localStorage.getItem('adminToken');
      if (!adminToken) {
        router.push('/admin/login');
        return;
      }
    }

    loadData();
  }, [router]);

  const loadData = async () => {
    setLoading(true);
    try {
      const ordersData = await adminAPI.getAllOrders();
      setOrders(ordersData);
    } catch (error: any) {
      console.error('Error loading data:', error);
      if (error.message?.includes('token') || error.message?.includes('unauthorized')) {
        router.push('/admin/login');
      }
    } finally {
      setLoading(false);
    }
  };

  const filteredOrders = orders.filter(order => {
    if (filter === 'all') return true;
    const paymentStatus = order.payment_status?.toLowerCase() || 'pending';
    if (filter === 'success') return paymentStatus === 'success' || paymentStatus === 'paid';
    if (filter === 'pending') return paymentStatus === 'pending';
    if (filter === 'failed') return paymentStatus === 'failed' || paymentStatus === 'cancelled';
    return true;
  });

  const totalPaymentPages = Math.max(1, Math.ceil(filteredOrders.length / PAYMENTS_PER_PAGE));
  const currentPaymentPage = Math.min(paymentPage, totalPaymentPages);
  const paginatedPayments = filteredOrders.slice(
    (currentPaymentPage - 1) * PAYMENTS_PER_PAGE,
    currentPaymentPage * PAYMENTS_PER_PAGE
  );

  const totalRevenue = orders
    .filter(o => o.payment_status === 'success' || o.payment_status === 'paid')
    .reduce((sum, o) => sum + (o.total_price || 0), 0);

  const pendingPayments = orders.filter(o => 
    o.payment_status === 'pending' || !o.payment_status
  ).length;

  const successfulPayments = orders.filter(o => 
    o.payment_status === 'success' || o.payment_status === 'paid'
  ).length;

  const getPaymentStatusIcon = (status: string) => {
    const paymentStatus = status?.toLowerCase() || 'pending';
    if (paymentStatus === 'success' || paymentStatus === 'paid') {
      return <CheckCircle className="w-5 h-5 text-green-500" />;
    }
    if (paymentStatus === 'failed' || paymentStatus === 'cancelled') {
      return <XCircle className="w-5 h-5 text-red-500" />;
    }
    return <Clock className="w-5 h-5 text-yellow-500" />;
  };

  const getPaymentStatusBadge = (status: string) => {
    const paymentStatus = status?.toLowerCase() || 'pending';
    if (paymentStatus === 'success' || paymentStatus === 'paid') {
      return 'bg-green-100 text-green-800';
    }
    if (paymentStatus === 'failed' || paymentStatus === 'cancelled') {
      return 'bg-red-100 text-red-800';
    }
    return 'bg-yellow-100 text-yellow-800';
  };

  const getOrderDate = (order: any) =>
    order?.createdAt ?? order?.created_at ?? order?.order_date ?? order?.created ?? null;

  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return '—';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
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
            <div className="max-w-7xl mx-auto">
              <h1 className="text-lg sm:text-xl font-bold mb-4 sm:mb-6 text-gray-800">Payment</h1>
              
              <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-4 sm:mb-6">
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-green-100 flex items-center justify-center">
                      <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 text-green-600" />
                    </div>
                  </div>
                  <h3 className="text-[10px] sm:text-xs font-medium text-gray-600 mb-0.5">Total Revenue</h3>
                  <p className="text-base sm:text-xl font-bold text-gray-800">${totalRevenue.toFixed(2)}</p>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-green-100 flex items-center justify-center">
                      <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 text-green-600" />
                    </div>
                  </div>
                  <h3 className="text-[10px] sm:text-xs font-medium text-gray-600 mb-0.5">Successful</h3>
                  <p className="text-base sm:text-xl font-bold text-gray-800">{successfulPayments}</p>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-yellow-100 flex items-center justify-center">
                      <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-600" />
                    </div>
                  </div>
                  <h3 className="text-[10px] sm:text-xs font-medium text-gray-600 mb-0.5">Pending</h3>
                  <p className="text-base sm:text-xl font-bold text-gray-800">{pendingPayments}</p>
                </div>
              </div>

              <div className="bg-white rounded-lg shadow-sm overflow-hidden border border-gray-200">
                <div className="p-3 sm:p-4 border-b border-gray-200 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-gray-800">Payment History</h2>
                    <p className="text-xs text-gray-500 mt-0.5">{filteredOrders.length} payment{filteredOrders.length !== 1 ? 's' : ''} · Page {currentPaymentPage} of {totalPaymentPages}</p>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <label htmlFor="payment-state-filter" className="text-xs font-medium text-gray-700 shrink-0">
                      Status
                    </label>
                    <select
                      id="payment-state-filter"
                      value={filter}
                      onChange={(e) => {
                        setFilter(e.target.value as 'all' | 'success' | 'pending' | 'failed');
                        setPaymentPage(1);
                      }}
                      className="px-3 py-2 rounded-lg text-sm border border-gray-300 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 min-w-[120px] shrink-0"
                    >
                      <option value="all">All</option>
                      <option value="success">Success</option>
                      <option value="pending">Pending</option>
                      <option value="failed">Failed</option>
                    </select>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[400px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200">
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Order ID</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Customer</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Amount</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Date</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {paginatedPayments.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-xs text-gray-500">
                            No payments found
                          </td>
                        </tr>
                      ) : (
                        paginatedPayments.map((order, index) => (
                          <tr 
                            key={order._id} 
                            className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}
                            onClick={() => router.push(`/admin/orders/${order._id}`)}
                            style={{ cursor: 'pointer' }}
                          >
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs font-medium text-gray-900">
                              {String(order.order_id || order._id).slice(-5).padStart(5, '0')}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              {order.shipping_address?.full_name || 'N/A'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs font-semibold text-gray-900">
                              ${order.total_price?.toFixed(2) || '0.00'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              {formatDate(getOrderDate(order))}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {getPaymentStatusIcon(order.payment_status)}
                                <span className={`px-2 py-0.5 inline-flex text-[10px] font-semibold rounded-full ${getPaymentStatusBadge(order.payment_status)}`}>
                                  {order.payment_status?.toUpperCase() || 'PENDING'}
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                {filteredOrders.length > PAYMENTS_PER_PAGE && (
                  <div className="flex items-center justify-between px-3 sm:px-4 py-2 border-t border-gray-200 bg-gray-50/50">
                    <button
                      type="button"
                      onClick={() => setPaymentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPaymentPage <= 1}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg disabled:opacity-50 disabled:pointer-events-none transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" /> Previous
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-600">
                        Page {currentPaymentPage} of {totalPaymentPages}
                      </span>
                      <div className="flex gap-1">
                        {Array.from({ length: totalPaymentPages }, (_, i) => i + 1).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setPaymentPage(p)}
                            className={`w-2 h-2 rounded-full transition-colors ${
                              p === currentPaymentPage ? 'bg-green-600' : 'bg-gray-300 hover:bg-gray-400'
                            }`}
                            aria-label={`Page ${p}`}
                          />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPaymentPage((p) => Math.min(totalPaymentPages, p + 1))}
                      disabled={currentPaymentPage >= totalPaymentPages}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg disabled:opacity-50 disabled:pointer-events-none transition-colors"
                    >
                      Next <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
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


