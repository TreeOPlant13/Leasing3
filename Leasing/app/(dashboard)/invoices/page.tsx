import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { formatCurrency, formatDate } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  DRAFT:    "bg-slate-100 text-slate-600",
  SENT:     "bg-blue-100 text-blue-700",
  VIEWED:   "bg-cyan-100 text-cyan-700",
  PAID:     "bg-green-100 text-green-700",
  OVERDUE:  "bg-red-100 text-red-700",
  CANCELLED:"bg-slate-100 text-slate-500",
};

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const session = (await getServerSession(authOptions)) as any;
  const { user } = session;

  const status = searchParams.status;
  const page   = Math.max(1, parseInt(searchParams.page ?? "1"));
  const limit  = 20;

  const where: any = {
    commission: { deal: { property: { orgId: user.orgId } } },
  };
  if (status) where.status = status;

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { issuedAt: "desc" },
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
    }),
    prisma.invoice.count({ where }),
  ]);

  const totalPages = Math.ceil(total / limit);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Invoices</h1>
          <p className="text-slate-500 text-sm mt-0.5">{total} invoice{total !== 1 ? "s" : ""} total</p>
        </div>
      </div>

      {/* Status filter tabs */}
      <div className="flex gap-1 mb-6 bg-slate-100 rounded-lg p-1 w-fit">
        {["", "DRAFT","SENT","VIEWED","PAID","OVERDUE"].map(s => (
          <Link key={s} href={s ? `/invoices?status=${s}` : "/invoices"}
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
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Invoice #</th>
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Landlord</th>
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Property / Tenant</th>
              <th className="text-left px-6 py-3 text-slate-600 font-medium">Status</th>
              <th className="text-right px-6 py-3 text-slate-600 font-medium">Total</th>
              <th className="text-right px-6 py-3 text-slate-600 font-medium">Balance</th>
              <th className="text-right px-6 py-3 text-slate-600 font-medium">Due</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoices.length === 0 && (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-slate-400">
                  No invoices found.
                </td>
              </tr>
            )}
            {invoices.map((inv: any) => {
              const paid    = inv.payments.reduce((s: number, p: any) => s + p.amount, 0);
              const balance = inv.totalAmount - paid;
              const isOverdue = inv.status === "OVERDUE" || (
                ["SENT","VIEWED"].includes(inv.status) && new Date(inv.dueAt) < new Date()
              );
              return (
                <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-4">
                    <Link href={`/invoices/${inv.id}`}
                      className="font-mono text-blue-600 hover:text-blue-700 font-medium text-xs">
                      {inv.invoiceNumber}
                    </Link>
                  </td>
                  <td className="px-6 py-4 text-slate-700">
                    {inv.commission.deal.property.landlordName ?? "—"}
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-slate-700">{inv.commission.deal.property.address}, {inv.commission.deal.property.city}</div>
                    <div className="text-slate-400 text-xs mt-0.5">{inv.commission.deal.tenantName}</div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`status-badge ${STATUS_STYLES[inv.status]}`}>{inv.status}</span>
                  </td>
                  <td className="px-6 py-4 text-right font-medium text-slate-800">
                    {formatCurrency(inv.totalAmount)}
                  </td>
                  <td className={`px-6 py-4 text-right font-medium ${balance > 0 ? (isOverdue ? "text-red-600" : "text-slate-700") : "text-green-600"}`}>
                    {balance > 0 ? formatCurrency(balance) : "Paid"}
                  </td>
                  <td className={`px-6 py-4 text-right text-xs ${isOverdue ? "text-red-600 font-semibold" : "text-slate-500"}`}>
                    {formatDate(inv.dueAt)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50">
            <span className="text-sm text-slate-500">Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              {page > 1 && <Link href={`/invoices?page=${page-1}${status?`&status=${status}`:""}`} className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-white">← Prev</Link>}
              {page < totalPages && <Link href={`/invoices?page=${page+1}${status?`&status=${status}`:""}`} className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-white">Next →</Link>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
