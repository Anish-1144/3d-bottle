'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AdminSidebar from '@/components/AdminSidebar';
import AdminHeader from '@/components/AdminHeader';
import { AdminSidebarProvider } from '@/components/AdminSidebarContext';
import { adminAPI } from '@/lib/api';
import { Package, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react';

const ORDERS_PER_PAGE = 10;

export default function AdminOrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [orderPage, setOrderPage] = useState(1);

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
    const matchesSearch = !searchQuery || 
      order.order_id?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.shipping_address?.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.shipping_address?.company_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.shipping_address?.email?.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesStatus = statusFilter === 'all' || order.order_status === statusFilter;
    const currentType = order?.order_type === 'company_label' ? 'standard' : 'custom';
    const matchesType = typeFilter === 'all' || typeFilter === currentType;
    
    return matchesSearch && matchesStatus && matchesType;
  });

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PER_PAGE));
  const currentOrderPage = Math.min(orderPage, totalOrderPages);
  const paginatedOrders = filteredOrders.slice(
    (currentOrderPage - 1) * ORDERS_PER_PAGE,
    currentOrderPage * ORDERS_PER_PAGE
  );

  const getStatusBadgeColor = (status: string) => {
    switch (status) {
      case 'pending_production':
        return 'bg-purple-100 text-purple-800';
      case 'printing':
        return 'bg-blue-100 text-blue-800';
      case 'packed':
        return 'bg-yellow-100 text-yellow-800';
      case 'shipped':
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getOrderDate = (order: any) =>
    order?.createdAt ?? order?.created_at ?? order?.order_date ?? order?.created ?? null;
  const getBottleType = (order: any) =>
    order?.order_type === "company_label" ? "Standard" : "Custom";

  const formatDate = (dateString: string | undefined | null) => {
    if (!dateString) return '—';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const formatDateTime = (dateString: string | undefined | null) => {
    if (!dateString) return '—';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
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
              <div className="flex flex-row items-center justify-between gap-3 mb-4 sm:mb-6">
                <h1 className="text-lg sm:text-xl font-bold text-gray-800">Order Lists</h1>
                <div className="bg-white rounded-lg shadow-sm p-2.5 sm:p-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-gray-400" />
                    <span className="text-xs sm:text-sm font-medium text-gray-700">Total: {orders.length}</span>
                  </div>
                </div>
              </div>
              
              <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4 mb-4 sm:mb-6 border border-gray-200">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1 relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Search by ID, name, company, email..."
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setOrderPage(1);
                      }}
                      className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-gray-400 shrink-0" />
                    <select
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setOrderPage(1);
                      }}
                      className="flex-1 sm:flex-none px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-green-500 min-w-[140px]"
                    >
                      <option value="all">All Status</option>
                      <option value="pending_production">Pending Production</option>
                      <option value="printing">Printing</option>
                      <option value="packed">Packed</option>
                      <option value="shipped">Shipped</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-gray-400 shrink-0" />
                    <select
                      value={typeFilter}
                      onChange={(e) => {
                        setTypeFilter(e.target.value);
                        setOrderPage(1);
                      }}
                      className="flex-1 sm:flex-none px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-green-500 min-w-[140px]"
                    >
                      <option value="all">All Types</option>
                      <option value="standard">Standard Bottle</option>
                      <option value="custom">Custom Bottle</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-lg shadow-sm overflow-hidden border border-gray-200">
                <div className="p-3 sm:p-4 border-b border-gray-200 bg-gray-50/50">
                  <h2 className="text-sm sm:text-base font-bold text-gray-800">All Orders</h2>
                  <p className="text-xs text-gray-500 mt-0.5">{filteredOrders.length} order{filteredOrders.length !== 1 ? 's' : ''} · Page {currentOrderPage} of {totalOrderPages}</p>
                </div>
                <div className="overflow-x-auto overflow-y-visible">
                  <table className="w-full min-w-[520px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200">
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider w-24 min-w-24">Order ID</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Customer</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider hidden md:table-cell">Company</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Date</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Type</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Qty</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Amount</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider hidden lg:table-cell">Delivery</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {paginatedOrders.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-6 text-center text-xs text-gray-500">
                            {searchQuery || statusFilter !== 'all' 
                              ? 'No orders found matching your filters' 
                              : 'No orders found'}
                          </td>
                        </tr>
                      ) : (
                        paginatedOrders.map((order, index) => (
                          <tr 
                            key={order._id} 
                            className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}
                            onClick={() => router.push(`/admin/orders/${String(order._id ?? order.order_id ?? '')}`)}
                            style={{ cursor: 'pointer' }}
                          >
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs font-medium text-gray-900 min-w-24" title={String(order.order_id || order._id)}>
                              {String(order.order_id || order._id).slice(-8)}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              {order.shipping_address?.full_name || 'N/A'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700 hidden md:table-cell">
                              {order.shipping_address?.company_name || 'N/A'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              {formatDate(getOrderDate(order))}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              <span
                                className={`px-2 py-0.5 inline-flex text-[10px] font-semibold rounded-full ${
                                  getBottleType(order) === "Standard"
                                    ? "bg-blue-100 text-blue-700"
                                    : "bg-emerald-100 text-emerald-700"
                                }`}
                              >
                                {getBottleType(order)}
                              </span>
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              {order.items?.reduce((sum: number, item: any) => sum + (item.quantity || 0), 0) || order.quantity || 0}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs font-semibold text-gray-900">
                              ${order.total_price?.toFixed(2) || '0.00'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700 hidden lg:table-cell">
                              {order.delivery_method === 'local_delivery'
                                ? 'Local'
                                : order.delivery_method === 'pickup'
                                  ? 'Pick-up'
                                  : 'Shipping'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap">
                              <span className={`px-2 py-0.5 inline-flex text-[10px] font-semibold rounded-full ${getStatusBadgeColor(order.order_status)}`}>
                                {order.order_status?.replace('_', ' ') || 'Unknown'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                {filteredOrders.length > ORDERS_PER_PAGE && (
                  <div className="flex items-center justify-between px-3 sm:px-4 py-2 border-t border-gray-200 bg-gray-50/50">
                    <button
                      type="button"
                      onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                      disabled={currentOrderPage <= 1}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg disabled:opacity-50 disabled:pointer-events-none transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" /> Previous
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-600">
                        Page {currentOrderPage} of {totalOrderPages}
                      </span>
                      <div className="flex gap-1">
                        {Array.from({ length: totalOrderPages }, (_, i) => i + 1).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setOrderPage(p)}
                            className={`w-2 h-2 rounded-full transition-colors ${
                              p === currentOrderPage ? 'bg-green-600' : 'bg-gray-300 hover:bg-gray-400'
                            }`}
                            aria-label={`Page ${p}`}
                          />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
                      disabled={currentOrderPage >= totalOrderPages}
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


