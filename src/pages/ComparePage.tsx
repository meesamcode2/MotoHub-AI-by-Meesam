import { CalendarCheck, Calculator, Plus, X } from 'lucide-react';
import { BikeImage } from '../components/BikeImage';
import { DEMO_MOTORCYCLES, formatPkr } from '../data/motorcycles';
import type { Motorcycle } from '../types/motohub';

interface ComparePageProps {
  compareIds: string[];
  onSetCompareSlot: (slotIndex: number, bikeId: string | null) => void;
  onBookBike: (bikeId: string) => void;
  onCalculateBike: (bikeId: string) => void;
}

export function ComparePage({
  compareIds,
  onSetCompareSlot,
  onBookBike,
  onCalculateBike,
}: ComparePageProps) {
  const slots: Array<Motorcycle | null> = [0, 1, 2].map((idx) => {
    const id = compareIds[idx];
    return id ? DEMO_MOTORCYCLES.find((b) => b.id === id) || null : null;
  });

  const selectedBikes = slots.filter((b): b is Motorcycle => b !== null);
  const lowestPrice =
    selectedBikes.length > 1 ? Math.min(...selectedBikes.map((b) => b.pricePkr)) : null;
  const maxTank =
    selectedBikes.length > 1
      ? Math.max(...selectedBikes.map((b) => b.specs.fuelTankLiters))
      : null;
  const lightestWeight =
    selectedBikes.length > 1
      ? Math.min(...selectedBikes.map((b) => b.specs.dryWeightKg))
      : null;
  const largestEngine =
    selectedBikes.length > 1 ? Math.max(...selectedBikes.map((b) => b.engineCc)) : null;

  const specRows: Array<{
    label: string;
    render: (bike: Motorcycle) => { text: string; highlight?: boolean; mono?: boolean };
  }> = [
    {
      label: 'Demo Price',
      render: (b) => ({
        text: formatPkr(b.pricePkr),
        highlight: lowestPrice !== null && b.pricePkr === lowestPrice,
        mono: true,
      }),
    },
    { label: 'Brand', render: (b) => ({ text: b.brand }) },
    { label: 'Category', render: (b) => ({ text: b.category }) },
    { label: 'Availability (Demo)', render: (b) => ({ text: `${b.availability} (${b.stockCount} units)` }) },
    {
      label: 'Engine Capacity',
      render: (b) => ({
        text: `${b.engineCc}cc`,
        highlight: largestEngine !== null && b.engineCc === largestEngine,
        mono: true,
      }),
    },
    { label: 'Engine Type', render: (b) => ({ text: b.specs.engineType }) },
    { label: 'Transmission', render: (b) => ({ text: b.specs.transmission }) },
    { label: 'Starting System', render: (b) => ({ text: b.specs.startingSystem }) },
    { label: 'Fuel Average (est.)', render: (b) => ({ text: b.specs.fuelAverageKmL, mono: true }) },
    {
      label: 'Fuel Tank',
      render: (b) => ({
        text: `${b.specs.fuelTankLiters} L`,
        highlight: maxTank !== null && b.specs.fuelTankLiters === maxTank,
        mono: true,
      }),
    },
    {
      label: 'Dry Weight',
      render: (b) => ({
        text: `${b.specs.dryWeightKg} kg`,
        highlight: lightestWeight !== null && b.specs.dryWeightKg === lightestWeight,
        mono: true,
      }),
    },
    { label: 'Front Brake', render: (b) => ({ text: b.specs.frontBrake }) },
    { label: 'Rear Brake', render: (b) => ({ text: b.specs.rearBrake }) },
    { label: 'Wheel Type', render: (b) => ({ text: b.specs.wheelType }) },
    { label: 'Seat Height', render: (b) => ({ text: `${b.specs.seatHeightMm} mm`, mono: true }) },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Compare Motorcycles
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Compare up to three demo models side by side. Key best-in-group figures are emphasized.
          </p>
        </div>
        <span className="text-xs text-zinc-400 tabular-nums">
          {selectedBikes.length} of 3 selected
        </span>
      </div>

      {/* Selector Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {slots.map((bike, slotIdx) => {
          const usedElsewhere = new Set(
            compareIds.filter((id, idx) => idx !== slotIdx && Boolean(id)),
          );
          const options = DEMO_MOTORCYCLES.filter((m) => !usedElsewhere.has(m.id));

          return (
            <div
              key={slotIdx}
              className="rounded-xl bg-[#141418] border border-zinc-800 overflow-hidden flex flex-col"
            >
              <div className="p-3 border-b border-zinc-800 flex items-center justify-between gap-2">
                <select
                  value={bike?.id || ''}
                  onChange={(e) => onSetCompareSlot(slotIdx, e.target.value || null)}
                  aria-label={`Select motorcycle for slot ${slotIdx + 1}`}
                  className="flex-1 h-9 px-2.5 rounded-md bg-[#0c0c0f] border border-zinc-700/80 text-xs text-zinc-100 focus:border-red-500 focus:outline-none"
                >
                  <option value="">Select Motorcycle {slotIdx + 1}</option>
                  {options.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatPkr(m.pricePkr)})
                    </option>
                  ))}
                </select>
                {bike && (
                  <button
                    type="button"
                    onClick={() => onSetCompareSlot(slotIdx, null)}
                    aria-label={`Remove ${bike.name} from comparison`}
                    className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {bike ? (
                <div className="flex-1 flex flex-col">
                  <div className="aspect-[4/3] bg-[#0d0d10]">
                    <BikeImage
                      src={bike.imageUrl}
                      alt={bike.name}
                      fallbackTitle={bike.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-4 space-y-3 mt-auto">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-white">{bike.name}</h2>
                      <p className="font-mono text-sm text-zinc-200 tabular-nums mt-0.5">
                        {formatPkr(bike.pricePkr)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onBookBike(bike.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors"
                      >
                        <CalendarCheck className="w-3.5 h-3.5" />
                        Book
                      </button>
                      <button
                        type="button"
                        onClick={() => onCalculateBike(bike.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition-colors"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        Finance
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center p-6 text-center text-zinc-500">
                  <Plus className="w-7 h-7 mb-2 text-zinc-600" />
                  <p className="text-xs">Choose a motorcycle above to fill slot {slotIdx + 1}.</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Side-by-Side Spec Matrix */}
      {selectedBikes.length > 0 && (
        <div className="rounded-xl border border-zinc-800 bg-[#141418] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#101014]">
                  <th className="py-3.5 px-4 text-xs font-medium text-zinc-400 w-[200px]">
                    Specification
                  </th>
                  {slots.map((bike, idx) => (
                    <th key={idx} className="py-3.5 px-4 text-sm font-semibold text-white">
                      {bike ? bike.name : <span className="text-zinc-600 font-normal">Empty Slot</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {specRows.map((row) => (
                  <tr key={row.label} className="hover:bg-zinc-800/25 transition-colors">
                    <td className="py-3 px-4 text-xs text-zinc-400 font-medium">{row.label}</td>
                    {slots.map((bike, idx) => {
                      if (!bike) {
                        return (
                          <td key={idx} className="py-3 px-4 text-xs text-zinc-600">
                            —
                          </td>
                        );
                      }
                      const cell = row.render(bike);
                      return (
                        <td
                          key={idx}
                          className={`py-3 px-4 text-[13px] ${
                            cell.mono ? 'font-mono tabular-nums' : ''
                          } ${cell.highlight ? 'text-red-400 font-semibold' : 'text-zinc-200'}`}
                        >
                          {cell.text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
