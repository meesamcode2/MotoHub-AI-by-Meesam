import { useMemo, useState } from 'react';
import {
  Calculator,
  CalendarCheck,
  GitCompareArrows,
  MessageSquareText,
  Search,
  X,
} from 'lucide-react';
import { BikeImage } from '../components/BikeImage';
import { DEMO_MOTORCYCLES, formatPkr } from '../data/motorcycles';
import type { Motorcycle, MotorcycleBrand, MotorcycleCategory } from '../types/motohub';

type BudgetFilter = 'all' | 'under-250k' | '250k-450k' | 'above-450k';

interface MotorcyclesPageProps {
  initialCategory?: MotorcycleCategory | 'All';
  compareIds: string[];
  onToggleCompare: (bikeId: string) => void;
  onBookBike: (bikeId: string) => void;
  onCalculateBike: (bikeId: string) => void;
  onAskAboutBike: (bike: Motorcycle) => void;
}

export function MotorcyclesPage({
  initialCategory = 'All',
  compareIds,
  onToggleCompare,
  onBookBike,
  onCalculateBike,
  onAskAboutBike,
}: MotorcyclesPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState<MotorcycleBrand | 'All'>('All');
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<MotorcycleCategory | 'All'>(initialCategory);
  const [selectedBike, setSelectedBike] = useState<Motorcycle | null>(null);

  const filteredBikes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return DEMO_MOTORCYCLES.filter((bike) => {
      if (brandFilter !== 'All' && bike.brand !== brandFilter) return false;
      if (categoryFilter !== 'All' && bike.category !== categoryFilter) return false;
      if (budgetFilter === 'under-250k' && bike.pricePkr >= 250000) return false;
      if (budgetFilter === '250k-450k' && (bike.pricePkr < 250000 || bike.pricePkr > 450000)) {
        return false;
      }
      if (budgetFilter === 'above-450k' && bike.pricePkr <= 450000) return false;
      if (q) {
        const haystack = `${bike.name} ${bike.brand} ${bike.category} ${bike.engineCc}cc ${bike.tagline}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [searchQuery, brandFilter, budgetFilter, categoryFilter]);

  const brands: Array<MotorcycleBrand | 'All'> = ['All', 'Honda', 'Suzuki', 'Yamaha'];
  const budgets: Array<{ id: BudgetFilter; label: string }> = [
    { id: 'all', label: 'Any Budget' },
    { id: 'under-250k', label: 'Under 250K' },
    { id: '250k-450k', label: '250K – 450K' },
    { id: 'above-450k', label: 'Above 450K' },
  ];
  const categories: Array<MotorcycleCategory | 'All'> = [
    'All',
    'Commuter',
    'Classic',
    'Touring',
    'Sport Street',
  ];

  const resetFilters = () => {
    setSearchQuery('');
    setBrandFilter('All');
    setBudgetFilter('all');
    setCategoryFilter('All');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Motorcycles Showroom
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Demo data inventory · For live showroom stock and pricing, ask Chat with Meesam.
          </p>
        </div>
        <div className="text-xs text-zinc-400 tabular-nums whitespace-nowrap">
          Showing {filteredBikes.length} of {DEMO_MOTORCYCLES.length} models
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-xl bg-[#141418] border border-zinc-800/90 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by model, brand, or engine capacity..."
              aria-label="Search motorcycles"
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#0c0c0f] border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500 focus:outline-none transition-colors"
            />
          </div>

          {/* Brand Segmented Control */}
          <div
            className="flex items-center gap-1 p-1 rounded-lg bg-[#0c0c0f] border border-zinc-800 overflow-x-auto"
            role="group"
            aria-label="Filter by brand"
          >
            {brands.map((brand) => (
              <button
                key={brand}
                type="button"
                onClick={() => setBrandFilter(brand)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  brandFilter === brand
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {brand}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-zinc-500 mr-1">Budget:</span>
            {budgets.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBudgetFilter(b.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                  budgetFilter === b.id
                    ? 'bg-zinc-800 text-white border-zinc-600'
                    : 'bg-transparent text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-zinc-500 mr-1">Category:</span>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as MotorcycleCategory | 'All')}
              aria-label="Filter by category"
              className="h-8 px-2.5 rounded-md bg-[#0c0c0f] border border-zinc-800 text-xs text-zinc-200 focus:border-red-500 focus:outline-none"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
            {(searchQuery || brandFilter !== 'All' || budgetFilter !== 'all' || categoryFilter !== 'All') && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs text-red-400 hover:text-red-300 px-2 py-1 whitespace-nowrap"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {filteredBikes.length === 0 ? (
        <div className="py-16 px-6 text-center rounded-xl bg-[#141418] border border-zinc-800">
          <p className="font-display text-lg font-medium text-white">No motorcycles match your filters</p>
          <p className="text-sm text-zinc-400 mt-1">
            Try clearing your search or widening your budget range.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium transition-colors"
          >
            Show All Motorcycles
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredBikes.map((bike) => {
            const isCompared = compareIds.includes(bike.id);
            const compareFull = !isCompared && compareIds.length >= 3;

            return (
              <article
                key={bike.id}
                className="rounded-xl overflow-hidden bg-[#141418] border border-zinc-800/90 hover:border-zinc-700 transition-colors flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setSelectedBike(bike)}
                  className="aspect-[4/3] bg-[#0d0d10] overflow-hidden text-left group focus-visible:outline-2"
                >
                  <BikeImage
                    src={bike.imageUrl}
                    alt={bike.name}
                    fallbackTitle={bike.name}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </button>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                    <span>
                      {bike.brand} <span aria-hidden="true">·</span> {bike.category}
                    </span>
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

                  <button
                    type="button"
                    onClick={() => setSelectedBike(bike)}
                    className="text-left mt-1.5 group"
                  >
                    <h2 className="font-display text-lg font-semibold text-white group-hover:text-red-400 transition-colors">
                      {bike.name}
                    </h2>
                  </button>

                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span className="font-mono text-[15px] font-semibold text-zinc-100 tabular-nums">
                      {formatPkr(bike.pricePkr)}
                    </span>
                    <span className="text-xs text-zinc-500">Demo Price</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs mt-4 py-3 border-t border-b border-zinc-800/80">
                    <div>
                      <div className="text-zinc-500">Engine</div>
                      <div className="font-mono text-zinc-200 mt-0.5 tabular-nums">
                        {bike.engineCc}cc
                      </div>
                    </div>
                    <div>
                      <div className="text-zinc-500">Fuel Avg</div>
                      <div className="font-mono text-zinc-200 mt-0.5 tabular-nums">
                        {bike.specs.fuelAverageKmL.replace(' km/L', '')} km/L
                      </div>
                    </div>
                    <div>
                      <div className="text-zinc-500">Demo Qty</div>
                      <div className="font-mono text-zinc-200 mt-0.5 tabular-nums">
                        {bike.stockCount} units
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-4 mt-auto">
                    <button
                      type="button"
                      onClick={() => onBookBike(bike.id)}
                      className="flex-1 py-2 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      Book / Test Ride
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCompare(bike.id)}
                      disabled={compareFull}
                      title={
                        compareFull
                          ? 'Maximum 3 motorcycles can be compared'
                          : isCompared
                            ? 'Remove from compare'
                            : 'Add to compare'
                      }
                      className={`p-2 rounded-lg border text-xs transition-colors ${
                        isCompared
                          ? 'bg-red-600/15 border-red-500/40 text-red-400'
                          : compareFull
                            ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed'
                            : 'bg-zinc-800/70 border-zinc-700/70 text-zinc-300 hover:text-white'
                      }`}
                      aria-label={isCompared ? `Remove ${bike.name} from compare` : `Compare ${bike.name}`}
                    >
                      <GitCompareArrows className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onCalculateBike(bike.id)}
                      title="Estimate installments"
                      aria-label={`Calculate installments for ${bike.name}`}
                      className="p-2 rounded-lg bg-zinc-800/70 border border-zinc-700/70 text-zinc-300 hover:text-white transition-colors"
                    >
                      <Calculator className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAskAboutBike(bike)}
                      title="Ask Chat with Meesam"
                      aria-label={`Ask Chat with Meesam about ${bike.name}`}
                      className="p-2 rounded-lg bg-zinc-800/70 border border-zinc-700/70 text-zinc-300 hover:text-white transition-colors"
                    >
                      <MessageSquareText className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Motorcycle Specification Detail Modal */}
      {selectedBike && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bike-detail-title"
          onClick={() => setSelectedBike(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#141418] border border-zinc-700/80 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/9] bg-[#0c0c0f]">
              <BikeImage
                src={selectedBike.imageUrl}
                alt={selectedBike.name}
                fallbackTitle={selectedBike.name}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedBike(null)}
                aria-label="Close specifications"
                className="absolute top-4 right-4 p-2 rounded-lg bg-black/70 text-white hover:bg-black transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-zinc-400">
                    {selectedBike.brand} · {selectedBike.category} · {selectedBike.availability} (Demo Data)
                  </p>
                  <h2 id="bike-detail-title" className="font-display text-2xl font-semibold text-white mt-1">
                    {selectedBike.name}
                  </h2>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs text-zinc-400">Demo Showroom Price</p>
                  <p className="font-mono text-xl font-semibold text-white tabular-nums">
                    {formatPkr(selectedBike.pricePkr)}
                  </p>
                </div>
              </div>

              <p className="text-sm text-zinc-300 leading-relaxed">{selectedBike.description}</p>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 py-4 border-t border-b border-zinc-800 text-sm">
                <div>
                  <span className="text-xs text-zinc-500 block">Engine</span>
                  <span className="text-zinc-200 font-mono text-xs tabular-nums">
                    {selectedBike.engineCc}cc · {selectedBike.specs.engineType}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-zinc-500 block">Transmission</span>
                  <span className="text-zinc-200 text-xs">{selectedBike.specs.transmission}</span>
                </div>
                <div>
                  <span className="text-xs text-zinc-500 block">Starting</span>
                  <span className="text-zinc-200 text-xs">{selectedBike.specs.startingSystem}</span>
                </div>
                <div>
                  <span className="text-xs text-zinc-500 block">Fuel Economy</span>
                  <span className="text-zinc-200 font-mono text-xs tabular-nums">
                    {selectedBike.specs.fuelAverageKmL}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-zinc-500 block">Fuel Tank</span>
                  <span className="text-zinc-200 font-mono text-xs tabular-nums">
                    {selectedBike.specs.fuelTankLiters} L
                  </span>
                </div>
                <div>
                  <span className="text-xs text-zinc-500 block">Dry Weight</span>
                  <span className="text-zinc-200 font-mono text-xs tabular-nums">
                    {selectedBike.specs.dryWeightKg} kg
                  </span>
                </div>
                <div>
                  <span className="text-xs text-zinc-500 block">Brakes (F / R)</span>
                  <span className="text-zinc-200 text-xs">
                    {selectedBike.specs.frontBrake} / {selectedBike.specs.rearBrake}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-zinc-500 block">Wheels</span>
                  <span className="text-zinc-200 text-xs">{selectedBike.specs.wheelType}</span>
                </div>
                <div>
                  <span className="text-xs text-zinc-500 block">Colors</span>
                  <span className="text-zinc-200 text-xs">{selectedBike.colors.join(', ')}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedBike.id;
                    setSelectedBike(null);
                    onBookBike(id);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium transition-colors"
                >
                  <CalendarCheck className="w-4 h-4" />
                  Book / Test Ride
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedBike.id;
                    setSelectedBike(null);
                    onCalculateBike(id);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium transition-colors"
                >
                  <Calculator className="w-4 h-4" />
                  Estimate Installments
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const bike = selectedBike;
                    setSelectedBike(null);
                    onAskAboutBike(bike);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium transition-colors"
                >
                  <MessageSquareText className="w-4 h-4 text-red-400" />
                  Ask Chat with Meesam
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
