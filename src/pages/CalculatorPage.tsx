import { useMemo, useState } from 'react';
import { CalendarCheck, MessageSquareText } from 'lucide-react';
import { DEMO_MOTORCYCLES, formatPkr } from '../data/motorcycles';

interface CalculatorPageProps {
  initialBikeId?: string;
  onBookBike: (bikeId: string) => void;
  onAskPlan: (prompt: string) => void;
}

const DURATION_OPTIONS = [6, 12, 18, 24, 36];

export function CalculatorPage({ initialBikeId, onBookBike, onAskPlan }: CalculatorPageProps) {
  const initialBike =
    DEMO_MOTORCYCLES.find((b) => b.id === initialBikeId) || DEMO_MOTORCYCLES[4]; // Honda CB 150F

  const [selectedBikeId, setSelectedBikeId] = useState<string>(initialBike.id);
  const [price, setPrice] = useState<number>(initialBike.pricePkr);
  const [downPaymentPercent, setDownPaymentPercent] = useState<number>(30);
  const [months, setMonths] = useState<number>(12);
  const [annualMarkupRate, setAnnualMarkupRate] = useState<number>(0);

  const handleBikeChange = (id: string) => {
    setSelectedBikeId(id);
    if (id !== 'custom') {
      const found = DEMO_MOTORCYCLES.find((b) => b.id === id);
      if (found) setPrice(found.pricePkr);
    }
  };

  const calculation = useMemo(() => {
    const safePrice = Math.max(0, Number.isFinite(price) ? price : 0);
    const safeDownPct = Math.min(90, Math.max(0, Number.isFinite(downPaymentPercent) ? downPaymentPercent : 0));
    const safeMarkup = Math.min(50, Math.max(0, Number.isFinite(annualMarkupRate) ? annualMarkupRate : 0));

    const downPaymentAmount = Math.round((safePrice * safeDownPct) / 100);
    const financedAmount = Math.max(0, safePrice - downPaymentAmount);
    const years = months / 12;
    // Simple flat-rate showroom markup estimate
    const totalMarkup = Math.round(financedAmount * (safeMarkup / 100) * years);
    const totalFinancedPayable = financedAmount + totalMarkup;
    const monthlyInstallment = months > 0 ? Math.round(totalFinancedPayable / months) : 0;
    const grandTotalCost = downPaymentAmount + totalFinancedPayable;

    const downShare = grandTotalCost > 0 ? (downPaymentAmount / grandTotalCost) * 100 : 0;
    const principalShare = grandTotalCost > 0 ? (financedAmount / grandTotalCost) * 100 : 0;
    const markupShare = grandTotalCost > 0 ? (totalMarkup / grandTotalCost) * 100 : 0;

    // Preview schedule (first 6 months or full term up to 12 displayed with final row note)
    const scheduleRows: Array<{ month: number; payment: number; remaining: number }> = [];
    let remaining = totalFinancedPayable;
    for (let m = 1; m <= months; m++) {
      const payment = m === months ? remaining : Math.min(monthlyInstallment, remaining);
      remaining = Math.max(0, remaining - payment);
      scheduleRows.push({ month: m, payment, remaining });
    }

    return {
      safePrice,
      downPaymentAmount,
      financedAmount,
      totalMarkup,
      monthlyInstallment,
      grandTotalCost,
      downShare,
      principalShare,
      markupShare,
      scheduleRows,
    };
  }, [price, downPaymentPercent, months, annualMarkupRate]);

  const selectedBikeObj = DEMO_MOTORCYCLES.find((b) => b.id === selectedBikeId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
          Installment Calculator
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          All figures shown are illustrative estimates using a flat-rate formula. Final terms are
          confirmed by the showroom team.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input Controls */}
        <section className="lg:col-span-5 p-6 rounded-xl bg-[#141418] border border-zinc-800 space-y-5">
          <div>
            <label htmlFor="calc-bike" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Motorcycle (Demo Catalog)
            </label>
            <select
              id="calc-bike"
              value={selectedBikeId}
              onChange={(e) => handleBikeChange(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm text-zinc-100 focus:border-red-500 focus:outline-none"
            >
              {DEMO_MOTORCYCLES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} — {formatPkr(b.pricePkr)}
                </option>
              ))}
              <option value="custom">Custom Price</option>
            </select>
          </div>

          <div>
            <label htmlFor="calc-price" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Motorcycle Price (PKR)
            </label>
            <input
              id="calc-price"
              type="number"
              min={50000}
              max={5000000}
              step={1000}
              value={price}
              onChange={(e) => {
                setSelectedBikeId('custom');
                setPrice(Number(e.target.value));
              }}
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm font-mono text-zinc-100 tabular-nums focus:border-red-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="calc-down" className="font-medium text-zinc-300">
                Down Payment ({downPaymentPercent}%)
              </label>
              <span className="font-mono text-zinc-200 tabular-nums">
                {formatPkr(calculation.downPaymentAmount)}
              </span>
            </div>
            <input
              id="calc-down"
              type="range"
              min={10}
              max={80}
              step={5}
              value={downPaymentPercent}
              onChange={(e) => setDownPaymentPercent(Number(e.target.value))}
              className="w-full accent-red-600 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
              <span>10%</span>
              <span>40%</span>
              <span>80%</span>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-300 mb-1.5">
              Duration (Months)
            </span>
            <div className="grid grid-cols-5 gap-1.5 p-1 rounded-lg bg-[#0c0c0f] border border-zinc-800">
              {DURATION_OPTIONS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setMonths(term)}
                  className={`py-2 rounded-md text-xs font-mono font-medium tabular-nums transition-colors ${
                    months === term
                      ? 'bg-red-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {term}m
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="calc-markup" className="font-medium text-zinc-300">
                Optional Annual Markup Rate (%)
              </label>
              <span className="font-mono text-zinc-200 tabular-nums">{annualMarkupRate}% / yr</span>
            </div>
            <input
              id="calc-markup"
              type="number"
              min={0}
              max={50}
              step={0.5}
              value={annualMarkupRate}
              onChange={(e) => setAnnualMarkupRate(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-lg bg-[#0c0c0f] border border-zinc-700 text-sm font-mono text-zinc-100 tabular-nums focus:border-red-500 focus:outline-none"
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Set to 0% for an equal-split principal estimate without markup.
            </p>
          </div>
        </section>

        {/* Results Panel */}
        <section className="lg:col-span-7 space-y-6">
          <div className="p-6 rounded-xl bg-[#141418] border border-zinc-800 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-zinc-800">
              <div>
                <p className="text-xs text-zinc-400">Estimated Monthly Installment</p>
                <p className="font-mono text-3xl sm:text-4xl font-semibold text-white mt-1 tabular-nums">
                  {formatPkr(calculation.monthlyInstallment)}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Estimate only · {months} monthly payments
                  {annualMarkupRate > 0 ? ` · ${annualMarkupRate}% annual flat markup` : ' · 0% markup'}
                </p>
              </div>
              <div className="flex flex-col sm:items-end gap-2">
                {selectedBikeObj && (
                  <button
                    type="button"
                    onClick={() => onBookBike(selectedBikeObj.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <CalendarCheck className="w-3.5 h-3.5" />
                    Book {selectedBikeObj.name}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onAskPlan(
                      `What are the official showroom installment rules and required documents for ${
                        selectedBikeObj ? selectedBikeObj.name : `a ${formatPkr(price)} motorcycle`
                      } with ${downPaymentPercent}% down payment over ${months} months?`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white bg-zinc-800/80 hover:bg-zinc-700 transition-colors whitespace-nowrap"
                >
                  <MessageSquareText className="w-3.5 h-3.5 text-red-400" />
                  Verify policy with Meesam
                </button>
              </div>
            </div>

            {/* Cost Breakdown Numbers */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-zinc-500">Down Payment</p>
                <p className="font-mono text-sm font-medium text-zinc-100 mt-1 tabular-nums">
                  {formatPkr(calculation.downPaymentAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Financed Principal</p>
                <p className="font-mono text-sm font-medium text-zinc-100 mt-1 tabular-nums">
                  {formatPkr(calculation.financedAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Estimated Markup</p>
                <p className="font-mono text-sm font-medium text-red-400 mt-1 tabular-nums">
                  {formatPkr(calculation.totalMarkup)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Total Payable</p>
                <p className="font-mono text-sm font-semibold text-white mt-1 tabular-nums">
                  {formatPkr(calculation.grandTotalCost)}
                </p>
              </div>
            </div>

            {/* Horizontal Stacked Allocation Bar */}
            <div className="space-y-2">
              <div className="h-3 w-full rounded-full overflow-hidden flex bg-zinc-900">
                <div
                  className="h-full bg-zinc-400 transition-all duration-200"
                  style={{ width: `${calculation.downShare}%` }}
                  title={`Down Payment: ${calculation.downShare.toFixed(1)}%`}
                />
                <div
                  className="h-full bg-zinc-600 transition-all duration-200"
                  style={{ width: `${calculation.principalShare}%` }}
                  title={`Financed Principal: ${calculation.principalShare.toFixed(1)}%`}
                />
                <div
                  className="h-full bg-red-600 transition-all duration-200"
                  style={{ width: `${calculation.markupShare}%` }}
                  title={`Estimated Markup: ${calculation.markupShare.toFixed(1)}%`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-zinc-400" />
                  Down Payment ({calculation.downShare.toFixed(0)}%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-zinc-600" />
                  Principal ({calculation.principalShare.toFixed(0)}%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-red-600" />
                  Markup ({calculation.markupShare.toFixed(0)}%)
                </span>
              </div>
            </div>
          </div>

          {/* Schedule Preview */}
          <div className="rounded-xl bg-[#141418] border border-zinc-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Estimated Payment Schedule</h2>
              <span className="text-xs text-zinc-500">Illustrative estimate</span>
            </div>
            <div className="max-h-[280px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#101014] border-b border-zinc-800">
                  <tr>
                    <th className="py-2.5 px-5 font-medium text-zinc-400">Month</th>
                    <th className="py-2.5 px-5 font-medium text-zinc-400 text-right">
                      Installment (Est.)
                    </th>
                    <th className="py-2.5 px-5 font-medium text-zinc-400 text-right">
                      Remaining Balance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {calculation.scheduleRows.map((row) => (
                    <tr key={row.month} className="hover:bg-zinc-800/25">
                      <td className="py-2.5 px-5 font-mono text-zinc-300 tabular-nums">
                        Month {row.month}
                      </td>
                      <td className="py-2.5 px-5 font-mono text-zinc-100 text-right tabular-nums">
                        {formatPkr(row.payment)}
                      </td>
                      <td className="py-2.5 px-5 font-mono text-zinc-400 text-right tabular-nums">
                        {formatPkr(row.remaining)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
