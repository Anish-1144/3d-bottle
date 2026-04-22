'use client';

import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Image from 'next/image';
import { 
  LayoutDashboard,
  ListOrdered,
  CreditCard,
  Truck,
  BarChart3,
  Tag,
  BadgeDollarSign,
  Settings,
  LogOut,
  Menu,
  X
} from 'lucide-react';
import { useAdminSidebar } from './AdminSidebarContext';

interface AdminSidebarProps {
  orders?: any[];
  selectedOrderId?: string | null;
  onOrderSelect?: (orderId: string) => void;
}

export default function AdminSidebar({}: AdminSidebarProps = {}) {
  const router = useRouter();
  const pathname = usePathname();
  
  // Try to use context, fallback to local state if not in provider
  let sidebarContext;
  try {
    sidebarContext = useAdminSidebar();
  } catch (e) {
    sidebarContext = null;
  }
  
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const isCollapsed = sidebarContext ? sidebarContext.isCollapsed : localCollapsed;
  const setIsCollapsed = sidebarContext ? sidebarContext.setIsCollapsed : setLocalCollapsed;

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
    }
    router.push('/admin/login');
  };

  const navigationItems = [
    { icon: LayoutDashboard, label: 'Dashboard', path: '/admin/dashboard' },
    { icon: ListOrdered, label: 'Order Lists', path: '/admin/orders' },
    { icon: CreditCard, label: 'Payment', path: '/admin/payment' },
    { icon: BarChart3, label: 'Analytics', path: '/admin/analytics' },
    { icon: Truck, label: 'Delivery', path: '/admin/delivery-partner' },
    { icon: BadgeDollarSign, label: 'Pricing', path: '/admin/pricing' },
    { icon: Tag, label: 'Coupon Code', path: '/admin/coupons' },
  ];

  const isActive = (path: string) => {
    if (path === '/admin/dashboard') {
      return pathname === '/admin/dashboard' || pathname === '/admin';
    }
    return pathname?.startsWith(path);
  };

  return (
    <>
      {/* Sidebar - hidden on mobile (menu in top navbar); visible on lg+ */}
      <aside 
        className={`hidden lg:flex flex-col h-screen transition-all duration-300 shrink-0 ${
          isCollapsed ? 'w-20' : 'w-64'
        }`}
        style={{ 
          backgroundColor: '#ffffff',
          borderRight: '1px solid #e5e7eb'
        }}
      >
        {/* Logo Section */}
        <div className="flex items-center justify-center py-4 px-3 " style={{ borderColor: '#e5e7eb' }}>
          <Image
            src={isCollapsed ? "/logo1.jpg" : "/logo.jpg"}
            alt="Logo"
            width={isCollapsed ? 32 : 140}
            height={isCollapsed ? 32 : 150}
            className="object-contain rounded-lg"
          />
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 flex flex-col justify-start py-4 px-3 overflow-y-auto">
          <div className="space-y-1">
            {navigationItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.path);
              
              return (
                <button
                  key={item.path}
                  onClick={() => {
                    router.push(item.path);
                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                      setIsCollapsed(true);
                    }
                  }}
                  className={`w-full flex items-center justify-start  ${isCollapsed ? 'px-6' : 'gap-2 px-6'} py-2.5 rounded-lg transition-colors`}
                  style={{
                    backgroundColor: active ? '#22c55e' : 'transparent',
                    color: active ? '#ffffff' : '#1f2937',
                  }}
                  onMouseEnter={(e) => {
                    if (!active) {
                      e.currentTarget.style.backgroundColor = '#f3f4f6';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!active) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }
                  }}
                  title={isCollapsed ? item.label : ''}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!isCollapsed && (
                    <span className="text-sm font-medium text-center">{item.label}</span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Divider */}
        <div className="px-3">
          <div className="border-t" style={{ borderColor: '#e5e7eb' }}></div>
        </div>

        {/* Footer Items */}
        <div className="py-4 px-3 flex flex-col items-center">
          <button
            onClick={() => {
              router.push('/admin/settings');
              if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                setIsCollapsed(true);
              }
            }}
            className={`w-full flex items-center justify-center ${isCollapsed ? 'px-2' : 'gap-2 px-3'} py-2.5 mb-1.5 rounded-lg transition-colors`}
            style={{
              backgroundColor: isActive('/admin/settings') ? '#22c55e' : 'transparent',
              color: isActive('/admin/settings') ? '#ffffff' : '#1f2937',
            }}
            onMouseEnter={(e) => {
              if (!isActive('/admin/settings')) {
                e.currentTarget.style.backgroundColor = '#f3f4f6';
              }
            }}
            onMouseLeave={(e) => {
              if (!isActive('/admin/settings')) {
                e.currentTarget.style.backgroundColor = 'transparent';
              }
            }}
            title={isCollapsed ? 'Settings' : ''}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {!isCollapsed && (
              <span className="text-sm font-medium">Settings</span>
            )}
          </button>
          <button
            onClick={handleLogout}
            className={`w-full flex items-center justify-center ${isCollapsed ? 'px-2' : 'gap-2 px-3'} py-2.5 rounded-lg transition-colors`}
            style={{
              backgroundColor: 'transparent',
              color: '#1f2937',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#f3f4f6';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
            title={isCollapsed ? 'Logout' : ''}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isCollapsed && (
              <span className="text-sm font-medium">Logout</span>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}

