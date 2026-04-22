'use client';

import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Search, ChevronDown, Menu, X, LayoutDashboard, ListOrdered, CreditCard, BarChart3, Truck, Tag, Settings, LogOut } from 'lucide-react';
import { useAdminSidebar } from './AdminSidebarContext';
import Image from 'next/image';

export default function AdminHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const [searchQuery, setSearchQuery] = useState('');
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Get sidebar context (with fallback for when not in provider)
  let sidebarContext;
  try {
    sidebarContext = useAdminSidebar();
  } catch (e) {
    sidebarContext = null;
  }

  // Navigation items for search and mobile menu
  const navigationItems = [
    { label: 'Dashboard', path: '/admin/dashboard', icon: LayoutDashboard, keywords: ['dashboard', 'home', 'main', 'overview'] },
    { label: 'Order Lists', path: '/admin/orders', icon: ListOrdered, keywords: ['order', 'orders', 'list', 'lists', 'order list'] },
    { label: 'Payment', path: '/admin/payment', icon: CreditCard, keywords: ['payment', 'payments', 'pay', 'transaction', 'transactions'] },
    { label: 'Analytics', path: '/admin/analytics', icon: BarChart3, keywords: ['analytics', 'analysis', 'stats', 'statistics', 'report', 'reports'] },
    { label: 'Delivery', path: '/admin/delivery-partner', icon: Truck, keywords: ['delivery', 'partner', 'partners', 'shipping', 'courier', 'logistics'] },
    { label: 'Coupon Code', path: '/admin/coupons', icon: Tag, keywords: ['coupon', 'coupons', 'discount', 'promo', 'code'] },
  ];

  const isActive = (path: string) => {
    if (path === '/admin/dashboard') return pathname === '/admin/dashboard' || pathname === '/admin';
    return pathname?.startsWith(path);
  };

  const navTo = (path: string) => {
    router.push(path);
    setMobileMenuOpen(false);
  };

  // Handle search
  const handleSearch = (query: string) => {
    if (!query.trim()) return;

    const lowerQuery = query.toLowerCase().trim();
    
    // Find matching navigation item
    const matchedItem = navigationItems.find(item => {
      const labelMatch = item.label.toLowerCase().includes(lowerQuery);
      const keywordMatch = item.keywords.some(keyword => keyword.includes(lowerQuery) || lowerQuery.includes(keyword));
      return labelMatch || keywordMatch;
    });

    if (matchedItem) {
      router.push(matchedItem.path);
      setSearchQuery(''); // Clear search after navigation
    }
  };

  const handleSearchKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSearch(searchQuery);
    }
  };

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = () => {
      setShowUserDropdown(false);
      setMobileMenuOpen(false);
    };
    if (showUserDropdown || mobileMenuOpen) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [showUserDropdown, mobileMenuOpen]);

  // Get admin user from localStorage
  const getAdminUser = () => {
    if (typeof window === 'undefined') {
      return { name: 'Admin User', email: 'admin@example.com' };
    }
    try {
      const userStr = localStorage.getItem('adminUser');
      if (userStr) {
        return JSON.parse(userStr);
      }
    } catch (e) {
      console.error('Error parsing admin user:', e);
    }
    return { name: 'Admin User', email: 'admin@example.com' };
  };

  const adminUser = getAdminUser();

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
    }
    setMobileMenuOpen(false);
    router.push('/admin/login');
  };

  return (
    <header
      className="h-12 lg:h-14 flex items-center justify-between px-3 sm:px-4 lg:px-6 shadow-sm border-b relative"
      style={{ backgroundColor: "#ffffff", borderColor: "#e5e7eb" }}
      dir="ltr"
    >
      {/* Left: Mobile menu button (mobile only) + Sidebar toggle (desktop) + Title */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Mobile: Hamburger opens top navbar menu */}
        {isMobile && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setMobileMenuOpen(!mobileMenuOpen);
            }}
            className="p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
            aria-label="Open menu"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        )}
        {/* Desktop: Sidebar toggle */}
        {!isMobile && sidebarContext && (
          <button
            onClick={sidebarContext.toggleSidebar}
            className="p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
            title={
              sidebarContext.isCollapsed ? "Expand sidebar" : "Collapse sidebar"
            }
          >
            {sidebarContext.isCollapsed ? (
              <Menu className="w-5 h-5" />
            ) : (
              <X className="w-5 h-5" />
            )}
          </button>
        )}
        <h1
          className="text-base sm:text-lg font-semibold text-gray-800 truncate"
          dir="ltr"
        >
          Admin Dashboard
        </h1>
      </div>

      {/* Right: Search (desktop), User */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Search - hidden on small mobile */}
        <div className="relative hidden sm:block">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500" />
          <input
            type="text"
            placeholder="Search..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyPress={handleSearchKeyPress}
            className="pl-8 pr-3 py-1.5 rounded-lg bg-gray-50 text-gray-800 placeholder-gray-500 border border-gray-300 focus:outline-none focus:ring-2 focus:ring-green-500 text-sm w-40 lg:w-52"
          />
        </div>

        {/* Language - desktop only */}
        <div className="hidden lg:flex items-center gap-1.5 px-2 py-1.5">
          <Image
            src="https://flagcdn.com/w40/ca.png"
            alt="Canada"
            width={20}
            height={10}
            className="rounded-sm object-cover shrink-0"
          />
          <span className="text-xs text-gray-700">EN</span>
        </div>

        {/* User profile - compact on mobile */}
        <div className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowUserDropdown(!showUserDropdown);
            }}
            className="flex items-center gap-1.5 sm:gap-2 px-2 py-1.5 text-gray-700 hover:text-gray-900 transition-colors rounded-lg hover:bg-gray-50"
          >
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-pink-500 flex items-center justify-center text-white text-xs font-semibold shrink-0">
              {adminUser.name?.charAt(0) || "A"}
            </div>
            <div className="text-left hidden sm:block">
              <div className="text-xs font-medium text-gray-800 leading-tight">
                {adminUser.name || "Admin"}
              </div>
              <div className="text-[10px] text-gray-600">Admin</div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-gray-600 hidden sm:block" />
          </button>
          {showUserDropdown && (
            <div
              className="absolute right-0 mt-1.5 w-44 bg-white rounded-lg shadow-lg z-20 border border-gray-200 py-1"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-3 py-2 border-b border-gray-100">
                <div className="text-xs font-medium text-gray-800">
                  {adminUser.name || "Admin User"}
                </div>
                <div className="text-[10px] text-gray-600 truncate">
                  {adminUser.email || "admin@example.com"}
                </div>
              </div>
              <button
                onClick={() => {
                  router.push("/admin/settings");
                  setShowUserDropdown(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-gray-700 hover:bg-gray-100"
              >
                Settings
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile menu dropdown - full-width below navbar */}
      {isMobile && mobileMenuOpen && (
        <div
          className="absolute top-full left-0 right-0 bg-white border-b border-gray-200 shadow-lg z-30 max-h-[calc(100vh-3rem)] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="py-2 px-2">
            {navigationItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.path);
              return (
                <button
                  key={item.path}
                  onClick={() => navTo(item.path)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm transition-colors ${
                    active
                      ? "bg-green-100 text-green-800 font-medium"
                      : "text-gray-700 hover:bg-gray-100"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
            <div className="border-t border-gray-200 my-2" />
            <button
              onClick={() => navTo("/admin/settings")}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm ${isActive("/admin/settings") ? "bg-green-100 text-green-800 font-medium" : "text-gray-700 hover:bg-gray-100"}`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              Settings
            </button>
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm text-gray-700 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Logout
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

