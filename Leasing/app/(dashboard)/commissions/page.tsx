import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { formatCurrency, formatDate } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  PENDING:  "bg-amber-100 text-amber-700",
  APPROVED: "bg-blue-100 text-blue-700",
  DISPUTED: "bg-red-100 text-red-700",
  PAID:     "bg-green-100 text-green-700",
};

export default async function CommissionsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const session = (await getServerSession(authOptions)) as any;
  const { user } = session;

  const status = searchParams.status;
  const page   = Math.max(1, parseInt(searchParams.page ?? "1"));
  const limit  = 20;

  const where: any = { deal: { property: { orgId: user.orgId } } };
  if (status) where.status = status;
  if (user.role === "BROKER") where.deal = { ...where.deal, brokerId: user.id };

  const [commissions, total] = await Promise.all([
    prisma.commission.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { deal: { updatedAt: "desc" } },
      include: {
        deal: {
          include: {
            property: { select: { address: true, city: true } },
            broker:   { select: { email: true } },
          },
        },
        splits: { include: { user: { select: { email: true } } } },
        invoices: { select: { id: true, invoiceNumber: true, status: true } },
        approvedBy: { select: { email: true } },
      },
    }),
    prisma.commission.count({ where }),
  ]);

  const totalPages = Math.ceil(total / limit);
  const statuses = ["PENDING","APPROVED","DISPUTED","PAID"];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Commissions</h1>
          <p className="text-slate-500 text-sm mt-0.5">{total} commission{total !== 1 ? "s" : ""}</p>
        </div>
      </div>

      {/* Status filter tabs */}
      <div className="flex gap-1 mb-6 bg-slate-100 rounded-lg p-1 w-fit">
        {["", ...statuses].map(s => (
          <Link key={s} href={s ? `/commissions?status=${s}` : "/commissions"}
            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              (status ?? "") === s
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {s || "All"}
          </Link>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Deal / Property</th>
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Broker</th>
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Structure</th>
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Status</th>
              <th className="text-right px-6 py-3 text-slate-600 font-medium">Gross Amount</th>
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Invoice</th>
              <th className="text-right px-6 py-3 text-slate-600 font-medium">Approved</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {commissions.length === 0 && (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-slate-400">
                  No commissions found.
                </td>
              </tr>
            )}
            {commissions.map((c: any) => (
              <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                <td className="px-6 py-4">
                  <Link href={`/deals/${c.deal.id}`} className="font-medium text-slate-900 hover:text-blue-600 transition-colors">
                    {c.deal.tenantName}
                  </Link>
                  <div className="text-slate-400 text-xs mt-0.5">
                    {c.deal.property.address}, {c.deal.property.city}
                  </div>
                </td>
                <td className="px-6 py-4 text-slate-500 text-xs">{c.deal.broker.email.split("@")[0]}</td>
                <td className="px-6 py-4">
                  <div className="text-slate-700 text-xs font-medium">{c.structureType.replace("_"," ")}</div>
                  <div className="text-slate-400 text-xs">
                    {c.structureType.startsWith("PCT") ? `${c.rate}%` : c.structureType === "PER_SQFT" ? `$${c.rate}/SF` : `$${c.rate.toLocaleString()}`}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <span className={`status-badge ${STATUS_STYLES[c.status] ?? "bg-slate-100 text-slate-600"}`}>{c.status}</span>
                </td>
                <td className="px-6 py-4 text-right font-semibold text-slate-800">
                  {formatCurrency(c.grossAmount)}
                </td>
                <td className="px-6 py-4">
                  {c.invoices[0] ? (
                    <Link href={`/invoices/${c.invoices[0].id}`}
                      className="font-mono text-xs text-blue-600 hover:underline">
                      {c.invoices[0].invoiceNumber}
                    </Link>
                  ) : (
                    c.status === "APPROVED"
                      ? <Link href="/invoices" className="text-xs text-green-600 hover:underline">+ Create Invoice</Link>
                      : <span className="text-slate-400 text-xs">—</span>
                  )}
                </td>
                <td className="px-6 py-4 text-right text-xs text-slate-400">
                  {c.approvedAt ? formatDate(c.approvedAt) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50">
            <span className="text-sm text-slate-500">Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              {page > 1 && (
                <Link href={`/commissions?page=${page-1}${status?`&status=${status}`:""}`}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-white">← Prev</Link>
              )}
              {page < totalPages && (
                <Link href={`/commissions?page=${page+1}${status?`&status=${status}`:""}`}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-white">Next →</Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
