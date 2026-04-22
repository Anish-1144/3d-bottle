'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bar, BarChart, Cell, Pie, PieChart, Sector, XAxis, YAxis } from 'recharts';
import AdminSidebar from '@/components/AdminSidebar';
import AdminHeader from '@/components/AdminHeader';
import { AdminSidebarProvider } from '@/components/AdminSidebarContext';
import { adminAPI } from '@/lib/api';
import { DollarSign, Package, Users } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

export default function AdminAnalyticsPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [timeRange, setTimeRange] = useState<'today' | '7d' | '30d' | '90d' | 'all'>('30d');
  const [pieActiveIndex, setPieActiveIndex] = useState<number>(0);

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
      setOrders(ordersData || []);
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

  // Filter orders by selected time range
  const now = new Date();
  const filteredOrders = orders.filter((o) => {
    const d = getOrderDate(o);
    if (!d) return false;
    const date = new Date(d);
    if (isNaN(date.getTime())) return false;
    if (timeRange === 'all') return true;
    if (timeRange === 'today') {
      return (
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate()
      );
    }
    const ms = now.getTime() - date.getTime();
    const days = ms / (1000 * 60 * 60 * 24);
    if (timeRange === '7d') return days <= 7;
    if (timeRange === '30d') return days <= 30;
    if (timeRange === '90d') return days <= 90;
    return true;
  });

  const paidOrders = filteredOrders.filter(
    (o) => o.payment_status === 'success' || o.payment_status === 'Success' || o.payment_status === 'paid'
  );

  const totalRevenue = paidOrders.reduce((sum, o) => sum + (o.total_price || 0), 0);
  const totalOrders = filteredOrders.length;
  const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
  const shippedCount = filteredOrders.filter((o) => o.order_status === 'shipped').length;

  const ordersByStatus = {
    pending: filteredOrders.filter((o) => o.order_status === 'pending_production').length,
    printing: filteredOrders.filter((o) => o.order_status === 'printing').length,
    packed: filteredOrders.filter((o) => o.order_status === 'packed').length,
    shipped: shippedCount,
    cancelled: filteredOrders.filter((o) => o.order_status === 'cancelled').length,
  };

  const STATUS_COLORS: Record<string, string> = {
    Pending: '#eab308',
    Printing: '#3b82f6',
    Packed: '#a855f7',
    Shipped: '#22c55e',
    Cancelled: '#ef4444',
  };
  const ordersByStatusChartData = [
    { name: 'Pending', count: ordersByStatus.pending, fill: STATUS_COLORS.Pending },
    { name: 'Printing', count: ordersByStatus.printing, fill: STATUS_COLORS.Printing },
    { name: 'Packed', count: ordersByStatus.packed, fill: STATUS_COLORS.Packed },
    { name: 'Shipped', count: ordersByStatus.shipped, fill: STATUS_COLORS.Shipped },
    { name: 'Cancelled', count: ordersByStatus.cancelled, fill: STATUS_COLORS.Cancelled },
  ];
  const statusChartConfig: ChartConfig = {
    count: { label: 'Orders' },
    ...Object.fromEntries(
      ordersByStatusChartData.map((d) => [d.name, { label: d.name, color: d.fill }])
    ),
  };

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyRevenueMap: Record<string, number> = {};
  paidOrders.forEach((o) => {
    const d = getOrderDate(o);
    if (!d) return;
    const date = new Date(d);
    if (isNaN(date.getTime())) return;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    monthlyRevenueMap[key] = (monthlyRevenueMap[key] || 0) + (o.total_price || 0);
  });
  const monthlyRevenue = Object.entries(monthlyRevenueMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([key, revenue]) => {
      const [y, m] = key.split('-');
      return {
        month: monthNames[parseInt(m, 10) - 1] + ' ' + y,
        monthKey: key,
        revenue,
      };
    });

  const PIE_COLORS = ['#22c55e', '#16a34a', '#15803d', '#166534', '#14532d', '#4ade80', '#86efac', '#bbf7d0', '#dcfce7', '#a3e635', '#84cc16', '#65a30d'];
  const revenueChartData = monthlyRevenue.map((item, index) => ({
    name: item.month,
    revenue: item.revenue,
    fill: PIE_COLORS[index % PIE_COLORS.length],
  }));
  const revenueChartConfig: ChartConfig = monthlyRevenue.reduce(
    (acc, item, index) => ({
      ...acc,
      [item.monthKey]: {
        label: item.month,
        color: PIE_COLORS[index % PIE_COLORS.length],
      },
    }),
    { revenue: { label: 'Revenue' } } as ChartConfig
  );

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const ordersByDay: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  filteredOrders.forEach((o) => {
    const d = getOrderDate(o);
    if (!d) return;
    const date = new Date(d);
    const day = date.getDay();
    ordersByDay[day] = (ordersByDay[day] || 0) + 1;
  });
  const peakDayNum = Object.entries(ordersByDay).sort((a, b) => b[1] - a[1])[0]?.[0];
  const peakDayName = peakDayNum !== undefined ? dayNames[parseInt(peakDayNum, 10)] : '—';
  const topMonthEntry = monthlyRevenue.length > 0
    ? monthlyRevenue.reduce((best, cur) => (cur.revenue > best.revenue ? cur : best), monthlyRevenue[0])
    : null;
  const prevMonthRevenue = monthlyRevenue.length >= 2
    ? monthlyRevenue[monthlyRevenue.length - 2].revenue
    : 0;
  const currentMonthRevenue = monthlyRevenue.length >= 1 ? monthlyRevenue[monthlyRevenue.length - 1].revenue : 0;
  const growthRate =
    prevMonthRevenue > 0 && currentMonthRevenue > 0
      ? ((currentMonthRevenue - prevMonthRevenue) / prevMonthRevenue) * 100
      : null;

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
            <div className="max-w-7xl mx-auto" dir="ltr">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 sm:mb-6">
                <h1 className="text-lg sm:text-xl font-bold text-gray-800">Analytics</h1>
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  <button
                    onClick={() => setTimeRange('today')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      timeRange === 'today'
                        ? 'bg-green-500 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    onClick={() => setTimeRange('7d')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      timeRange === '7d'
                        ? 'bg-green-500 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    7d
                  </button>
                  <button
                    onClick={() => setTimeRange('30d')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      timeRange === '30d'
                        ? 'bg-green-500 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    30d
                  </button>
                  <button
                    onClick={() => setTimeRange('90d')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      timeRange === '90d'
                        ? 'bg-green-500 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    90d
                  </button>
                  <button
                    onClick={() => setTimeRange('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      timeRange === 'all'
                        ? 'bg-green-500 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4 sm:mb-6">
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-green-100 flex items-center justify-center">
                      <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 text-green-600" />
                    </div>
                  </div>
                  <h3 className="text-[10px] sm:text-xs font-medium text-gray-600 mb-0.5">Total Revenue</h3>
                  <p className="text-base sm:text-xl font-bold text-gray-800">${totalRevenue.toFixed(2)}</p>
                  <p className="text-[10px] text-gray-500 mt-1">Paid orders</p>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-blue-100 flex items-center justify-center">
                      <Package className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600" />
                    </div>
                  </div>
                  <h3 className="text-[10px] sm:text-xs font-medium text-gray-600 mb-0.5">Total Orders</h3>
                  <p className="text-base sm:text-xl font-bold text-gray-800">{totalOrders}</p>
                  <p className="text-[10px] text-gray-500 mt-1">In period</p>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-purple-100 flex items-center justify-center">
                      <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 text-purple-600" />
                    </div>
                  </div>
                  <h3 className="text-[10px] sm:text-xs font-medium text-gray-600 mb-0.5">Avg Order</h3>
                  <p className="text-base sm:text-xl font-bold text-gray-800">${averageOrderValue.toFixed(2)}</p>
                  <p className="text-[10px] text-gray-500 mt-1">Revenue ÷ orders</p>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-orange-100 flex items-center justify-center">
                      <Users className="w-4 h-4 sm:w-5 sm:h-5 text-orange-600" />
                    </div>
                  </div>
                  <h3 className="text-[10px] sm:text-xs font-medium text-gray-600 mb-0.5">Shipped</h3>
                  <p className="text-base sm:text-xl font-bold text-gray-800">{shippedCount}</p>
                  <p className="text-[10px] text-gray-500 mt-1">In period</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
                <Card className="flex flex-col">
                  <CardHeader className="items-center pb-0 px-3 sm:px-6 pt-3 sm:pt-6">
                    <CardTitle className="text-sm sm:text-base text-gray-800">Revenue by Month</CardTitle>
                    <CardDescription className="text-xs text-gray-500">
                      {timeRange === 'today' ? 'Today' : timeRange === '7d' ? 'Last 7 days' : timeRange === '30d' ? 'Last 30 days' : timeRange === '90d' ? 'Last 90 days' : 'All time'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1 pb-0 px-3 sm:px-6">
                    {monthlyRevenue.length === 0 ? (
                      <p className="text-xs text-gray-500 w-full text-center py-8">No revenue data</p>
                    ) : (
                      <ChartContainer
                        config={revenueChartConfig}
                        className="mx-auto aspect-square max-h-[250px] w-full"
                      >
                        <PieChart>
                          <ChartTooltip
                            cursor={false}
                            content={<ChartTooltipContent />}
                          />
                          <Pie
                            data={revenueChartData}
                            dataKey="revenue"
                            nameKey="name"
                            innerRadius={60}
                            strokeWidth={5}
                            stroke="#fff"
                            activeIndex={pieActiveIndex}
                            activeShape={(props: unknown) => {
                              const p = props as { outerRadius?: number; [k: string]: unknown };
                              return <Sector {...p} outerRadius={(p.outerRadius ?? 0) + 10} />;
                            }}
                            onMouseEnter={(_: unknown, index: number) => setPieActiveIndex(index)}
                            onMouseLeave={() => setPieActiveIndex(0)}
                          />
                        </PieChart>
                      </ChartContainer>
                    )}
                  </CardContent>
                  <CardFooter className="flex-col gap-1 px-3 sm:px-6 text-xs">
                    <div className="text-gray-600 font-medium">
                      Total: ${totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </CardFooter>
                </Card>

                <Card className="flex flex-col">
                  <CardHeader className="items-center pb-0 px-3 sm:px-6 pt-3 sm:pt-6">
                    <CardTitle className="text-sm sm:text-base text-gray-800">Orders by Status</CardTitle>
                    <CardDescription className="text-xs text-gray-500">
                      {timeRange === 'today' ? 'Today' : timeRange === '7d' ? 'Last 7 days' : timeRange === '30d' ? 'Last 30 days' : timeRange === '90d' ? 'Last 90 days' : 'All time'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1 pb-0 px-3 sm:px-6">
                    <ChartContainer
                      config={statusChartConfig}
                      className="mx-auto h-[260px] w-full"
                    >
                      <BarChart
                        data={ordersByStatusChartData}
                        layout="vertical"
                        margin={{ top: 8, right: 16, left: 8, bottom: 8 }}
                      >
                        <ChartTooltip
                          cursor={{ fill: 'rgba(0,0,0,0.05)' }}
                          content={({ payload }) =>
                            payload?.[0] ? (
                              <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 shadow-md">
                                <p className="text-sm font-medium text-gray-500 mb-1">{payload[0].payload.name}</p>
                                <p className="text-sm font-semibold text-gray-900">{payload[0].value} orders</p>
                              </div>
                            ) : null
                          }
                        />
                        <XAxis type="number" tickLine={false} axisLine={false} tickMargin={8} />
                        <YAxis
                          type="category"
                          dataKey="name"
                          tickLine={false}
                          axisLine={false}
                          tickMargin={8}
                          width={72}
                        />
                        <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={32}>
                          {ordersByStatusChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ChartContainer>
                  </CardContent>
                  <CardFooter className="flex-wrap gap-x-3 gap-y-1 px-3 sm:px-6 text-xs">
                    {ordersByStatusChartData.map((d) => (
                      <div key={d.name} className="flex items-center gap-1.5">
                        <div className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: d.fill }} />
                        <span className="text-gray-600">{d.name}</span>
                        <span className="font-semibold text-gray-800">{d.count}</span>
                      </div>
                    ))}
                  </CardFooter>
                </Card>
              </div>

              <div className="bg-white rounded-lg shadow-sm p-4 sm:p-6">
                <h2 className="text-sm sm:text-base font-bold text-gray-800 mb-3 sm:mb-4">Performance Summary</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <h3 className="text-xs font-medium text-gray-600 mb-1">Top Month</h3>
                    <p className="text-base sm:text-lg font-bold text-gray-800">{topMonthEntry ? topMonthEntry.month : '—'}</p>
                    <p className="text-xs text-gray-500">{topMonthEntry ? `$${topMonthEntry.revenue.toLocaleString()}` : 'No data'}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-medium text-gray-600 mb-1">Peak Day</h3>
                    <p className="text-base sm:text-lg font-bold text-gray-800">{peakDayName}</p>
                    <p className="text-xs text-gray-500">Most orders</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-medium text-gray-600 mb-1">MoM Growth</h3>
                    <p className={`text-base sm:text-lg font-bold ${growthRate !== null ? (growthRate >= 0 ? 'text-green-600' : 'text-red-600') : 'text-gray-800'}`}>
                      {growthRate !== null ? (growthRate >= 0 ? `+${growthRate.toFixed(1)}%` : `${growthRate.toFixed(1)}%`) : '—'}
                    </p>
                    <p className="text-xs text-gray-500">{growthRate !== null ? 'Last 2 months' : 'Need 2+ months'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
    </AdminSidebarProvider>
  );
}


