'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AdminSidebar from '@/components/AdminSidebar';
import AdminHeader from '@/components/AdminHeader';
import { AdminSidebarProvider } from '@/components/AdminSidebarContext';
import UniversalLoader from '@/components/UniversalLoader';
import { adminAPI } from '@/lib/api';
import { Users, Package, TrendingUp, Clock, ArrowUp, ArrowDown, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

const ORDERS_PER_PAGE = 10;

export default function AdminDashboardPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState('January');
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
      const [ordersData, statsData] = await Promise.all([
        adminAPI.getAllOrders(),
        adminAPI.getDashboardStats()
      ]);
      setOrders(ordersData);
      setStats(statsData);
    } catch (error: any) {
      console.error('Error loading data:', error);
      if (error.message?.includes('token') || error.message?.includes('unauthorized')) {
        router.push('/admin/login');
      }
    } finally {
      setLoading(false);
    }
  };

  const getOrderDate = (order: any) =>
    order?.createdAt ?? order?.created_at ?? order?.order_date ?? null;

  const getDayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const todayStart = getDayStart(new Date());
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);
  const oneWeekAgo = new Date(todayStart);
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
  const twoWeeksAgo = new Date(todayStart);
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

  const orderInRange = (order: any, start: Date, end: Date) => {
    const raw = getOrderDate(order);
    if (!raw) return false;
    const t = new Date(raw).getTime();
    return t >= start.getTime() && t < end.getTime();
  };

  const activeOrder = (o: any) => o.order_status !== 'cancelled' && o.order_status !== 'shipped';
  const paidOrder = (o: any) => (o.payment_status === 'success' || o.payment_status === 'paid') && (o.total_price ?? 0) > 0;

  const activeToday = orders.filter(o => activeOrder(o) && orderInRange(o, todayStart, new Date(todayStart.getTime() + 86400000))).length;
  const activeYesterday = orders.filter(o => activeOrder(o) && orderInRange(o, yesterdayStart, todayStart)).length;
  const activeOrders = orders.filter(o => activeOrder(o)).length;
  const activeOrdersTrend = activeYesterday > 0
    ? Math.round(((activeToday - activeYesterday) / activeYesterday) * 1000) / 10
    : (activeToday > 0 ? 100 : 0);

  const ordersThisWeek = orders.filter(o => orderInRange(o, oneWeekAgo, new Date(todayStart.getTime() + 86400000))).length;
  const ordersLastWeek = orders.filter(o => orderInRange(o, twoWeeksAgo, oneWeekAgo)).length;
  const totalOrders = stats?.totalOrders ?? orders.length;
  const totalOrdersTrend = ordersLastWeek > 0
    ? Math.round(((ordersThisWeek - ordersLastWeek) / ordersLastWeek) * 1000) / 10
    : (ordersThisWeek > 0 ? 100 : 0);

  const salesToday = orders.filter(o => paidOrder(o) && orderInRange(o, todayStart, new Date(todayStart.getTime() + 86400000))).reduce((s, o) => s + (o.total_price || 0), 0);
  const salesYesterday = orders.filter(o => paidOrder(o) && orderInRange(o, yesterdayStart, todayStart)).reduce((s, o) => s + (o.total_price || 0), 0);
  const totalSales = stats?.totalRevenue ?? orders.filter(paidOrder).reduce((sum, o) => sum + (o.total_price || 0), 0);
  const totalSalesTrend = salesYesterday > 0
    ? Math.round(((salesToday - salesYesterday) / salesYesterday) * 1000) / 10
    : (salesToday > 0 ? 100 : 0);

  const pendingToday = orders.filter(o => o.order_status === 'pending_production' && orderInRange(o, todayStart, new Date(todayStart.getTime() + 86400000))).length;
  const pendingYesterday = orders.filter(o => o.order_status === 'pending_production' && orderInRange(o, yesterdayStart, todayStart)).length;
  const totalPending = orders.filter(o => o.order_status === 'pending_production').length;
  const totalPendingTrend = pendingYesterday > 0
    ? Math.round(((pendingToday - pendingYesterday) / pendingYesterday) * 1000) / 10
    : (pendingToday > 0 ? 100 : 0);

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

  const formatDate = (dateString: string | undefined | null) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'N/A';
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const formatDateTime = (dateString: string | undefined | null) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'N/A';
    return date.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const sortedOrders = [...orders].sort(
    (a, b) => new Date(getOrderDate(b) || 0).getTime() - new Date(getOrderDate(a) || 0).getTime()
  );
  const totalOrderPages = Math.max(1, Math.ceil(sortedOrders.length / ORDERS_PER_PAGE));
  const currentOrderPage = Math.min(orderPage, totalOrderPages);
  const paginatedOrders = sortedOrders.slice(
    (currentOrderPage - 1) * ORDERS_PER_PAGE,
    currentOrderPage * ORDERS_PER_PAGE
  );

  if (loading) {
    return <UniversalLoader />;
  }

  return (
    <AdminSidebarProvider>
      <div className="flex h-screen overflow-hidden " style={{ backgroundColor: '#ededed' }}>
        <AdminSidebar />
        
        <div className="flex-1 flex flex-col overflow-hidden">
          <AdminHeader />
      
        <main className="flex-1 overflow-y-auto" style={{ backgroundColor: '#ededed' }}>
        <div className="p-4 sm:p-6 lg:p-8">
            <div className="max-w-7xl mx-auto">
              {/* Summary Cards - smaller typography */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4 sm:mb-6">
                {/* Active Orders */}
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-purple-100 flex items-center justify-center">
                      <Users className="w-4 h-4 sm:w-5 sm:h-5 text-purple-600" />
                    </div>
                  </div>
                  <h3 className="text-xs font-medium text-gray-600 mb-0.5">Active Orders</h3>
                  <p className="text-lg sm:text-xl font-bold text-gray-800">{activeOrders}</p>
                </div>

                {/* Total Order */}
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-yellow-100 flex items-center justify-center">
                      <Package className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-600" />
                    </div>
                  </div>
                  <h3 className="text-xs font-medium text-gray-600 mb-0.5">Total Order</h3>
                  <p className="text-lg sm:text-xl font-bold text-gray-800 mb-1">{totalOrders}</p>
                  <div className="hidden sm:inline-flex items-center gap-1 text-xs text-gray-800 bg-transparent">
                    {totalOrdersTrend >= 0 ? (
                      <>
                        <ArrowUp className="w-3 h-3 shrink-0" />
                        <span className="font-medium">{totalOrdersTrend}%</span>
                      </>
                    ) : (
                      <>
                        <ArrowDown className="w-3 h-3 shrink-0" />
                        <span className="font-medium">{Math.abs(totalOrdersTrend)}%</span>
                      </>
                    )}
                    <span>vs past week</span>
                  </div>
                </div>

                {/* Total Sales */}
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-green-100 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-green-600" />
                    </div>
                  </div>
                  <h3 className="text-xs font-medium text-gray-600 mb-0.5">Total Sales</h3>
                  <p className="text-lg sm:text-xl font-bold text-gray-800 mb-1">${totalSales.toFixed(2)}</p>
                  <div className="hidden sm:inline-flex items-center gap-1 text-xs text-gray-800 bg-transparent">
                    {totalSalesTrend >= 0 ? (
                      <>
                        <ArrowUp className="w-3 h-3 shrink-0" />
                        <span className="font-medium">{totalSalesTrend}%</span>
                        <span>vs yesterday</span>
                      </>
                    ) : (
                      <>
                        <ArrowDown className="w-3 h-3 shrink-0" />
                        <span className="font-medium">{Math.abs(totalSalesTrend)}%</span>
                        <span>vs yesterday</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Total Pending */}
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-orange-100 flex items-center justify-center">
                      <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-orange-600" />
                    </div>
                  </div>
                  <h3 className="text-xs font-medium text-gray-600 mb-0.5">Total Pending</h3>
                  <p className="text-lg sm:text-xl font-bold text-gray-800 mb-1">{totalPending}</p>
                  <div className="hidden sm:inline-flex items-center gap-1 text-xs text-gray-800 bg-transparent">
                    {totalPendingTrend >= 0 ? (
                      <>
                        <ArrowUp className="w-3 h-3 shrink-0" />
                        <span className="font-medium">{totalPendingTrend}%</span>
                      </>
                    ) : (
                      <>
                        <ArrowDown className="w-3 h-3 shrink-0" />
                        <span className="font-medium">{Math.abs(totalPendingTrend)}%</span>
                      </>
                    )}
                    <span>vs yesterday</span>
                  </div>
                </div>
              </div>

              {/* Recent Orders Table */}
              <div className="bg-white rounded-lg shadow-sm overflow-hidden">
                <div className="p-3 sm:p-4 border-b border-gray-200 flex flex-row items-center justify-between gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-gray-800">Recent Orders</h2>
                  <div className="relative shrink-0">
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="appearance-none bg-white border border-gray-300 rounded-lg px-3 py-1.5 pr-7 text-xs sm:text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-green-500"
                    >
                      <option>January</option>
                      <option>February</option>
                      <option>March</option>
                      <option>April</option>
                      <option>May</option>
                      <option>June</option>
                      <option>July</option>
                      <option>August</option>
                      <option>September</option>
                      <option>October</option>
                      <option>November</option>
                      <option>December</option>
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500 pointer-events-none" />
                  </div>
                </div>
                <div className="overflow-x-auto overflow-y-visible">
                  <table className="w-full min-w-[480px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200">
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider w-20 min-w-20">ID</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">NAME</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider hidden sm:table-cell">PRODUCT</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">DATE</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">QTY</th>
                        <th className="px-3 sm:px-4 py-2 text-left text-[10px] sm:text-xs font-semibold text-gray-600 uppercase tracking-wider">STATUS</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {paginatedOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-6 text-center text-xs text-gray-500">
                            No orders found
                          </td>
                        </tr>
                      ) : (
                        paginatedOrders.map((order, index) => (
                          <tr 
                            key={order._id} 
                            className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}
                            onClick={() => router.push(`/admin/orders/${order._id}`)}
                            style={{ cursor: 'pointer' }}
                          >
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs font-medium text-gray-900 min-w-20" title={String(order.order_id || order._id)}>
                              {String(order.order_id || order._id).slice(-8)}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              {order.shipping_address?.full_name || 'N/A'}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700 hidden sm:table-cell">Bottles</td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              {formatDate(getOrderDate(order))}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 whitespace-nowrap text-xs text-gray-700">
                              {order.items?.reduce((sum: number, item: any) => sum + (item.quantity || 0), 0) || order.quantity || 0}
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
                {sortedOrders.length > ORDERS_PER_PAGE && (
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

