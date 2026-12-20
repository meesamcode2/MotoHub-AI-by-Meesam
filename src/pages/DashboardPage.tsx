import {
  ArrowRight,
  Bike,
  BookOpen,
  Calculator,
  CalendarCheck,
  GitCompareArrows,
  MessageSquareText,
  SearchCheck,
} from 'lucide-react';
import { BikeImage } from '../components/BikeImage';
import { DEMO_MOTORCYCLES, formatPkr } from '../data/motorcycles';
import type { Motorcycle, MotorcycleCategory, PageId } from '../types/motohub';

interface DashboardPageProps {
  onNavigate: (page: PageId) => void;
  onSelectCategory: (category: MotorcycleCategory | 'All') => void;
  onBookBike: (bikeId: string) => void;
  onCalculateBike: (bikeId: string) => void;
  onCompareBike: (bikeId: string) => void;
}

export function DashboardPage({
  onNavigate,
  onSelectCategory,
  onBookBike,
  onCalculateBike,
  onCompareBike,
}: DashboardPageProps) {
  const heroBike = DEMO_MOTORCYCLES.find((b) => b.id === 'honda-cb-150f') || DEMO_MOTORCYCLES[0];
  const featuredBikes: Motorcycle[] = [
    DEMO_MOTORCYCLES.find((b) => b.id === 'honda-cg-125')!,
    DEMO_MOTORCYCLES.find((b) => b.id === 'yamaha-ybr-125')!,
    DEMO_MOTORCYCLES.find((b) => b.id === 'suzuki-gr-150')!,
  ].filter(Boolean);

  const totalUnits = DEMO_MOTORCYCLES.reduce((acc, b) => acc + b.stockCount, 0);
  const inStockModels = DEMO_MOTORCYCLES.filter((b) => b.availability === 'In Stock').length;
  const startingPrice = Math.min(...DEMO_MOTORCYCLES.map((b) => b.pricePkr));
  const brandCount = new Set(DEMO_MOTORCYCLES.map((b) => b.brand)).size;

  const categories: Array<{
    name: MotorcycleCategory;
    summary: string;
    count: number;
    ccRange: string;
  }> = [
    {
      name: 'Commuter',
      summary: 'High fuel efficiency for everyday city rides.',
      count: DEMO_MOTORCYCLES.filter((b) => b.category === 'Commuter').length,
      ccRange: '72cc – 124cc',
    },
    {
      name: 'Classic',
      summary: 'Proven mechanical durability with timeless profile.',
      count: DEMO_MOTORCYCLES.filter((b) => b.category === 'Classic').length,
      ccRange: '124cc',
    },
    {
      name: 'Touring',
      summary: 'Relaxed upright comfort for longer highway stretches.',
      count: DEMO_MOTORCYCLES.filter((b) => b.category === 'Touring').length,
      ccRange: '149cc',
    },
    {
      name: 'Sport Street',
      summary: 'Sharp styling, alloy wheels, and disc braking.',
      count: DEMO_MOTORCYCLES.filter((b) => b.category === 'Sport Street').length,
      ccRange: '149cc',
    },
  ];

  const bookingSteps = [
    {
      step: '01',
      title: 'Explore & Compare',
      detail: 'Browse demo specs, compare up to three motorcycles, and estimate monthly installments.',
    },
    {
      step: '02',
      title: 'Submit Request',
      detail: 'Pick a motorcycle, date, and time via the booking form or Chat with Meesam.',
    },
    {
      step: '03',
      title: 'Customer Confirmation',
      detail: 'Review your summary carefully and confirm details before forwarding to the showroom workflow.',
    },
    {
      step: '04',
      title: 'Human Approval',
      detail: 'Every request stays pending staff review. Test rides run for 20 minutes once approved.',
    },
  ];

  const quickActions = [
    {
      title: 'Chat with Meesam',
      subtitle: 'Live inventory, booking & policy RAG assistant',
      icon: MessageSquareText,
      action: () => onNavigate('assistant'),
    },
    {
      title: 'Compare Bikes',
      subtitle: 'Side-by-side specs for up to 3 models',
      icon: GitCompareArrows,
      action: () => onNavigate('compare'),
    },
    {
      title: 'Installment Calculator',
      subtitle: 'Estimate monthly payments & markup',
      icon: Calculator,
      action: () => onNavigate('calculator'),
    },
    {
      title: 'Book / Test Ride',
      subtitle: '20-min test ride or purchase booking',
      icon: CalendarCheck,
      action: () => onNavigate('booking'),
    },
    {
      title: 'Track Booking',
      subtitle: 'Check status by ID and registered email',
      icon: SearchCheck,
      action: () => onNavigate('track'),
    },
    {
      title: 'Knowledge Base',
      subtitle: 'Showroom policies & reference codes',
      icon: BookOpen,
      action: () => onNavigate('knowledge'),
    },
  ];

  return (
    <div className="space-y-10">
      {/* Split Showroom Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 rounded-xl overflow-hidden border border-zinc-800 bg-[#121216] items-stretch">
        <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <p className="text-xs font-medium text-zinc-400">
              MotoHub AI by Meesam <span aria-hidden="true">·</span> Classroom Demo Showroom
            </p>
            <h1 className="font-display font-semibold text-3xl sm:text-4xl lg:text-[42px] leading-[1.12] tracking-tight text-white max-w-xl">
              Intelligent Showroom. Smarter Rides.
            </h1>
            <p className="text-[15px] text-zinc-300 leading-relaxed max-w-lg">
              Inspect specifications across Honda, Suzuki, and Yamaha models, compare up to three
              motorcycles side by side, estimate monthly installments, and connect directly to the
              live showroom workflow through Chat with Meesam.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('motorcycles')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              Browse Motorcycles
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-100 border border-zinc-700/80 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <MessageSquareText className="w-4 h-4 text-red-400" />
              Chat with Meesam
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[380px] bg-[#0c0c0f]">
          <BikeImage
            src={heroBike.imageUrl}
            alt={heroBike.name}
            fallbackTitle={heroBike.name}
            className="w-full h-full object-cover object-center"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute bottom-5 left-6 right-6 flex items-end justify-between gap-4">
            <div>
              <p className="text-xs text-zinc-300">Featured Showroom Model</p>
              <p className="font-display text-lg font-semibold text-white">{heroBike.name}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-zinc-300">Demo Price</p>
              <p className="font-mono text-sm font-semibold text-white tabular-nums">
                {formatPkr(heroBike.pricePkr)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Inventory Overview Row */}
      <section aria-label="Inventory overview">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h2 className="font-display text-xl font-semibold text-white">Inventory Overview</h2>
          <span className="text-xs text-zinc-400">
            Initial showroom metrics reflect demo data
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-[#141418] border border-zinc-800/90">
            <p className="text-xs text-zinc-400">Listed Models</p>
            <p className="font-display text-2xl font-semibold text-white mt-1.5 tabular-nums">
              {DEMO_MOTORCYCLES.length}
            </p>
            <p className="text-xs text-zinc-500 mt-1">{brandCount} active brands</p>
          </div>
          <div className="p-5 rounded-xl bg-[#141418] border border-zinc-800/90">
            <p className="text-xs text-zinc-400">Demo Units Tracked</p>
            <p className="font-display text-2xl font-semibold text-white mt-1.5 tabular-nums">
              {totalUnits}
            </p>
            <p className="text-xs text-zinc-500 mt-1">{inStockModels} models in stock</p>
          </div>
          <div className="p-5 rounded-xl bg-[#141418] border border-zinc-800/90">
            <p className="text-xs text-zinc-400">Starting Price</p>
            <p className="font-mono text-xl font-semibold text-white mt-1.5 tabular-nums">
              {formatPkr(startingPrice)}
            </p>
            <p className="text-xs text-zinc-500 mt-1">Honda CD 70 (Demo)</p>
          </div>
          <div className="p-5 rounded-xl bg-[#141418] border border-zinc-800/90">
            <p className="text-xs text-zinc-400">Test Ride Duration</p>
            <p className="font-display text-2xl font-semibold text-white mt-1.5 tabular-nums">
              20 min
            </p>
            <p className="text-xs text-zinc-500 mt-1">Subject to staff approval</p>
          </div>
        </div>
      </section>

      {/* Featured Motorcycles */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">Featured Motorcycles</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Demo showroom catalog · Select any model to compare, finance, or request a ride
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('motorcycles')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-red-400 hover:text-red-300 transition-colors whitespace-nowrap"
          >
            View all 6 models
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {featuredBikes.map((bike) => (
            <article
              key={bike.id}
              className="group rounded-xl overflow-hidden bg-[#141418] border border-zinc-800/90 hover:border-zinc-700 transition-colors flex flex-col"
            >
              <div className="aspect-[4/3] bg-[#0e0e11] overflow-hidden">
                <BikeImage
                  src={bike.imageUrl}
                  alt={bike.name}
                  fallbackTitle={bike.name}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col">
                <div className="text-xs text-zinc-400 flex items-center gap-2">
                  <span>{bike.brand}</span>
                  <span aria-hidden="true">·</span>
                  <span>{bike.engineCc}cc</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      bike.availability === 'In Stock'
                        ? 'text-emerald-400'
                        : bike.availability === 'Limited Stock'
                          ? 'text-amber-400'
                          : 'text-zinc-300'
                    }
                  >
                    {bike.availability}
                  </span>
                </div>
                <h3 className="font-display text-lg font-semibold text-white mt-1.5">{bike.name}</h3>
                <p className="font-mono text-[15px] font-medium text-zinc-100 mt-1 tabular-nums">
                  {formatPkr(bike.pricePkr)}
                </p>
                <p className="text-xs text-zinc-400 mt-2 leading-relaxed flex-1">{bike.tagline}</p>

                <div className="grid grid-cols-3 gap-2 pt-4 mt-4 border-t border-zinc-800/80">
                  <button
                    type="button"
                    onClick={() => onCompareBike(bike.id)}
                    className="py-2 px-2 rounded-md text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800/70 hover:bg-zinc-700/80 transition-colors whitespace-nowrap"
                  >
                    Compare
                  </button>
                  <button
                    type="button"
                    onClick={() => onCalculateBike(bike.id)}
                    className="py-2 px-2 rounded-md text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800/70 hover:bg-zinc-700/80 transition-colors whitespace-nowrap"
                  >
                    Finance
                  </button>
                  <button
                    type="button"
                    onClick={() => onBookBike(bike.id)}
                    className="py-2 px-2 rounded-md text-xs font-medium text-white bg-red-600 hover:bg-red-700 transition-colors whitespace-nowrap"
                  >
                    Book
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Categories & Quick Actions */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        <div className="xl:col-span-5">
          <h2 className="font-display text-xl font-semibold text-white mb-4">
            Motorcycle Categories
          </h2>
          <div className="divide-y divide-zinc-800/80 border-t border-b border-zinc-800/80">
            {categories.map((cat) => (
              <button
                key={cat.name}
                type="button"
                onClick={() => {
                  onSelectCategory(cat.name);
                  onNavigate('motorcycles');
                }}
                className="w-full py-4 flex items-center justify-between gap-4 text-left hover:bg-zinc-900/60 px-2 transition-colors rounded-sm group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-100 group-hover:text-white">
                      {cat.name}
                    </span>
                    <span className="text-xs text-zinc-500 font-mono tabular-nums">
                      {cat.ccRange}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5 truncate">{cat.summary}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs text-zinc-400">
                  <span className="tabular-nums">{cat.count} models</span>
                  <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-red-400 transition-colors" />
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="xl:col-span-7">
          <h2 className="font-display text-xl font-semibold text-white mb-4">Quick Actions</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {quickActions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={item.action}
                  className="p-4 rounded-xl bg-[#141418] border border-zinc-800/90 hover:border-red-500/40 text-left transition-colors group"
                >
                  <Icon
                    className="w-5 h-5 text-red-400 mb-3 group-hover:translate-x-0.5 transition-transform"
                    strokeWidth={1.8}
                  />
                  <div className="text-sm font-medium text-zinc-100">{item.title}</div>
                  <div className="text-xs text-zinc-400 mt-1 leading-snug">{item.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4-Step Booking Process */}
      <section className="pt-2">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="font-display text-xl font-semibold text-white">Booking Process</h2>
          <span className="text-xs text-zinc-400 inline-flex items-center gap-1.5">
            <Bike className="w-3.5 h-3.5 text-red-400" />
            All requests remain pending human approval
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 border-t border-zinc-800/80 pt-6">
          {bookingSteps.map((s) => (
            <div key={s.step} className="space-y-2">
              <div className="font-mono text-xs font-medium text-red-400 tabular-nums">{s.step}</div>
              <h3 className="font-display text-base font-semibold text-white">{s.title}</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">{s.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
