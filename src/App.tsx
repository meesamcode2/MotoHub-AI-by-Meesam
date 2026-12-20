import { useEffect, useState } from 'react';
import { Menu, MessageSquareText } from 'lucide-react';
import { NAV_ITEMS, Sidebar } from './components/Sidebar';
import { fetchBackendHealth } from './lib/api';
import { AssistantPage } from './pages/AssistantPage';
import { BookingPage } from './pages/BookingPage';
import { CalculatorPage } from './pages/CalculatorPage';
import { ComparePage } from './pages/ComparePage';
import { DashboardPage } from './pages/DashboardPage';
import { KnowledgeBasePage } from './pages/KnowledgeBasePage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { MotorcyclesPage } from './pages/MotorcyclesPage';
import { TrackBookingPage } from './pages/TrackBookingPage';
import type { Motorcycle, MotorcycleCategory, PageId } from './types/motohub';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [n8nConfigured, setN8nConfigured] = useState<boolean | null>(null);

  // Cross-page navigation context
  const [catalogCategory, setCatalogCategory] = useState<MotorcycleCategory | 'All'>('All');
  const [compareIds, setCompareIds] = useState<string[]>([
    'honda-cb-150f',
    'yamaha-ybr-125',
    'suzuki-gr-150',
  ]);
  const [selectedBookingBikeId, setSelectedBookingBikeId] = useState<string>('honda-cb-150f');
  const [selectedCalcBikeId, setSelectedCalcBikeId] = useState<string>('honda-cb-150f');
  const [pendingChatPrompt, setPendingChatPrompt] = useState<{ id: number; text: string } | null>(
    null,
  );

  useEffect(() => {
    let mounted = true;
    fetchBackendHealth().then((health) => {
      if (mounted) {
        setN8nConfigured(health.n8nConfigured);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage);

  const handleToggleCompare = (bikeId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(bikeId)) {
        return prev.filter((id) => id !== bikeId);
      }
      if (prev.length >= 3) {
        return prev;
      }
      return [...prev, bikeId];
    });
  };

  const handleSetCompareSlot = (slotIndex: number, bikeId: string | null) => {
    setCompareIds((prev) => {
      const next = [prev[0] || '', prev[1] || '', prev[2] || ''];
      next[slotIndex] = bikeId || '';
      return next.filter(Boolean);
    });
  };

  const handleCompareAndNavigate = (bikeId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(bikeId)) return prev;
      if (prev.length >= 3) return [prev[0], prev[1], bikeId];
      return [...prev, bikeId];
    });
    setActivePage('compare');
  };

  const handleBookBike = (bikeId: string) => {
    setSelectedBookingBikeId(bikeId);
    setActivePage('booking');
  };

  const handleCalculateBike = (bikeId: string) => {
    setSelectedCalcBikeId(bikeId);
    setActivePage('calculator');
  };

  const handleAskAboutBike = (bike: Motorcycle) => {
    setPendingChatPrompt({
      id: Date.now(),
      text: `Tell me about ${bike.name} (${bike.engineCc}cc) — live availability, current price, installment options, and whether a 20-minute test ride slot can be requested.`,
    });
    setActivePage('assistant');
  };

  const handleAskPrompt = (prompt: string) => {
    setPendingChatPrompt({
      id: Date.now(),
      text: prompt,
    });
    setActivePage('assistant');
  };

  const isChatView = activePage === 'assistant';

  return (
    <div className="min-h-screen flex bg-[#09090B] text-[#F4F4F5]">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        compareCount={compareIds.length}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 border-b border-zinc-800/80 bg-[#09090B]/95 backdrop-blur-sm flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800/70 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-zinc-500 hidden sm:inline whitespace-nowrap">MotoHub AI</span>
              <span className="text-zinc-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-display font-medium text-white truncate">
                {currentNav?.label || 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activePage !== 'assistant' && (
              <button
                type="button"
                onClick={() => setActivePage('assistant')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                Chat with Meesam
              </button>
            )}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main
          className={`flex-1 w-full mx-auto ${
            isChatView
              ? 'px-3 sm:px-5 lg:px-6 py-4 max-w-[1600px]'
              : 'px-4 sm:px-6 lg:px-8 py-7 max-w-[1440px]'
          }`}
        >
          {activePage === 'dashboard' && (
            <DashboardPage
              onNavigate={setActivePage}
              onSelectCategory={setCatalogCategory}
              onBookBike={handleBookBike}
              onCalculateBike={handleCalculateBike}
              onCompareBike={handleCompareAndNavigate}
            />
          )}

          {activePage === 'motorcycles' && (
            <MotorcyclesPage
              initialCategory={catalogCategory}
              compareIds={compareIds}
              onToggleCompare={handleToggleCompare}
              onBookBike={handleBookBike}
              onCalculateBike={handleCalculateBike}
              onAskAboutBike={handleAskAboutBike}
            />
          )}

          {activePage === 'compare' && (
            <ComparePage
              compareIds={compareIds}
              onSetCompareSlot={handleSetCompareSlot}
              onBookBike={handleBookBike}
              onCalculateBike={handleCalculateBike}
            />
          )}

          {activePage === 'calculator' && (
            <CalculatorPage
              initialBikeId={selectedCalcBikeId}
              onBookBike={handleBookBike}
              onAskPlan={handleAskPrompt}
            />
          )}

          {activePage === 'assistant' && (
            <AssistantPage
              n8nConfigured={n8nConfigured}
              pendingPrompt={pendingChatPrompt}
              onConsumePendingPrompt={() => setPendingChatPrompt(null)}
            />
          )}

          {activePage === 'booking' && (
            <BookingPage
              initialBikeId={selectedBookingBikeId}
              n8nConfigured={n8nConfigured}
            />
          )}

          {activePage === 'track' && <TrackBookingPage n8nConfigured={n8nConfigured} />}

          {activePage === 'knowledge' && <KnowledgeBasePage n8nConfigured={n8nConfigured} />}

          {activePage === 'management' && (
            <AdminDashboardPage onLogoutSuccess={() => setActivePage('dashboard')} />
          )}
        </main>

        {/* Footer & Classroom Disclaimer */}
        <footer className="border-t border-zinc-800/80 px-4 sm:px-6 lg:px-8 py-4 mt-auto shrink-0 bg-[#0b0b0e]">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-500">
            <p className="text-zinc-400">
              Designed &amp; Developed by Muhammad Meesam Baloch.
            </p>
            <p>
              Classroom demonstration project · Initial showroom catalog uses demo data.
              All bookings require staff approval.
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
