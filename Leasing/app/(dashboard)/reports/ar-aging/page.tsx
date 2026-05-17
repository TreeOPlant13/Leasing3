import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate } from "@/lib/utils";
import { differenceInDays } from "date-fns";
import ARExportButton from "@/components/forms/ARExportButton";

async function getARData(orgId: string) {
  const invoices = await prisma.invoice.findMany({
    where: {
      status: { in: ["SENT","VIEWED","OVERDUE"] },
      commission: { deal: { property: { orgId } } },
    },
    include: {
      payments: { select: { amount: true } },
      commission: {
        include: {
          deal: {
            include: {
              property: { select: { address: true, city: true, landlordName: true } },
            },
          },
        },
      },
    },
  });

  const today = new Date();
  type Entry = { invoiceId: string; invoiceNumber: string; landlordName: string|null; address: string; tenantName: string; total: number; balance: number; dueAt: Date; daysOverdue: number; bucket: string; };
  const buckets: Record<string, Entry[]> = { current: [], "0_30": [], "31_60": [], "61_90": [], "90_plus": [] };
  const totals: Record<string, number>   = { current: 0, "0_30": 0, "31_60": 0, "61_90": 0, "90_plus": 0 };

  for (const inv of invoices) {
    const paid    = inv.payments.reduce((s,p) => s + p.amount, 0);
    const balance = inv.totalAmount - paid;
    if (balance <= 0) continue;

    const days = differenceInDays(today, inv.dueAt);
    const entry: Entry = {
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      landlordName: inv.commission.deal.property.landlordName,
      address: inv.commission.deal.property.address + ", " + inv.commission.deal.property.city,
      tenantName: inv.commission.deal.tenantName,
      total: inv.totalAmount,
      balance,
      dueAt: inv.dueAt,
      daysOverdue: Math.max(0, days),
      bucket: days <= 0 ? "current" : days <= 30 ? "0_30" : days <= 60 ? "31_60" : days <= 90 ? "61_90" : "90_plus",
    };

    buckets[entry.bucket].push(entry);
    totals[entry.bucket] += balance;
  }

  const grandTotal = Object.values(totals).reduce((s,v) => s + v, 0);
  return { buckets, totals, grandTotal };
}

const BUCKET_LABELS: Record<string,string> = {
  current: "Current", "0_30": "0–30 Days", "31_60": "31–60 Days", "61_90": "61–90 Days", "90_plus": "90+ Days",
};
const BUCKET_COLORS: Record<string,string> = {
  current: "text-green-700 bg-green-50",
  "0_30":  "text-amber-700 bg-amber-50",
  "31_60": "text-orange-700 bg-orange-50",
  "61_90": "text-red-600 bg-red-50",
  "90_plus": "text-red-800 bg-red-100",
};

export default async function ARAgingPage() {
  const session = (await getServerSession(authOptions)) as any;
  const { buckets, totals, grandTotal } = await getARData(session.user.orgId);

  const allEntries = Object.entries(buckets).flatMap(([bucket, entries]) =>
    entries.map(e => ({ ...e, bucket }))
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">AR Aging Report</h1>
          <p className="text-slate-500 text-sm mt-0.5">Outstanding commissions by aging bucket</p>
        </div>
        <ARExportButton entries={allEntries} />
      </div>

      {/* Summary buckets */}
      <div className="grid grid-cols-5 gap-4 mb-8">
        {Object.entries(BUCKET_LABELS).map(([key, label]) => (
          <div key={key} className={`rounded-xl p-5 ${BUCKET_COLORS[key]}`}>
            <div className="text-xs font-semibold uppercase tracking-wider opacity-70 mb-1">{label}</div>
            <div className="text-2xl font-bold">{formatCurrency(totals[key])}</div>
            <div className="text-xs opacity-60 mt-1">{buckets[key].length} invoice{buckets[key].length !== 1 ? "s" : ""}</div>
          </div>
        ))}
      </div>

      {/* Grand total */}
      <div className="bg-slate-900 text-white rounded-xl p-6 mb-8 flex items-center justify-between">
        <div className="text-lg font-semibold">Total Outstanding AR</div>
        <div className="text-3xl font-bold">{formatCurrency(grandTotal)}</div>
      </div>

      {/* Detailed table per bucket */}
      {Object.entries(BUCKET_LABELS).map(([key, label]) => {
        const entries = buckets[key];
        if (entries.length === 0) return null;
        return (
          <div key={key} className="mb-8">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-slate-800">{label}</h2>
              <span className="text-sm font-bold text-slate-700">{formatCurrency(totals[key])}</span>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-5 py-3 text-slate-500 font-medium">Invoice</th>
                    <th className="text-left px-5 py-3 text-slate-500 font-medium">Landlord</th>
                    <th className="text-left px-5 py-3 text-slate-500 font-medium">Property / Tenant</th>
                    <th className="text-right px-5 py-3 text-slate-500 font-medium">Total</th>
                    <th className="text-right px-5 py-3 text-slate-500 font-medium">Balance</th>
                    <th className="text-right px-5 py-3 text-slate-500 font-medium">Due</th>
                    <th className="text-right px-5 py-3 text-slate-500 font-medium">Days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((e: any) => (
                    <tr key={e.invoiceId} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <a href={`/invoices/${e.invoiceId}`} className="font-mono text-xs text-blue-600 hover:underline">{e.invoiceNumber}</a>
                      </td>
                      <td className="px-5 py-3 text-slate-600">{e.landlordName ?? "—"}</td>
                      <td className="px-5 py-3">
                        <div className="text-slate-700">{e.address}</div>
                        <div className="text-slate-400 text-xs">{e.tenantName}</div>
                      </td>
                      <td className="px-5 py-3 text-right text-slate-600">{formatCurrency(e.total)}</td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-900">{formatCurrency(e.balance)}</td>
                      <td className="px-5 py-3 text-right text-slate-500 text-xs">{formatDate(e.dueAt)}</td>
                      <td className={`px-5 py-3 text-right font-semibold text-xs ${e.daysOverdue > 0 ? "text-red-600" : "text-green-600"}`}>
                        {e.daysOverdue > 0 ? `+${e.daysOverdue}` : "Current"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {grandTotal === 0 && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-10 text-center">
          <div className="text-green-700 font-semibold text-lg">All accounts current!</div>
          <div className="text-green-500 text-sm mt-1">No outstanding AR balances.</div>
        </div>
      )}
    </div>
  );
}
