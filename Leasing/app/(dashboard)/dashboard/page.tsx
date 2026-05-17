import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import DashboardCharts from "@/components/charts/DashboardCharts";
import { formatCurrency } from "@/lib/utils";

async function getDashboardData(orgId: string, userId: string, role: string) {
  const dealFilter: any = { property: { orgId } };
  if (role === "BROKER") dealFilter.brokerId = userId;

  const [dealsByStatus, pendingApprovals, overdueInvoices, recentDeals, monthlyCommission] =
    await Promise.all([
      prisma.deal.groupBy({
        by: ["status"],
        where: dealFilter,
        _count: { id: true },
      }),
      prisma.commission.count({
        where: { deal: { property: { orgId } }, status: "PENDING" },
      }),
      prisma.invoice.count({
        where: {
          status: "OVERDUE",
          commission: { deal: { property: { orgId } } },
        },
      }),
      prisma.deal.findMany({
        where: dealFilter,
        take: 5,
        orderBy: { updatedAt: "desc" },
        include: {
          property: { select: { address: true, city: true } },
          commissions: { select: { grossAmount: true, status: true } },
        },
      }),
      prisma.commission.groupBy({
        by: [],
        where: {
          deal: { property: { orgId } },
          status: { in: ["APPROVED", "PAID"] },
        },
        _sum: { grossAmount: true },
      }),
    ]);

  return { dealsByStatus, pendingApprovals, overdueInvoices, recentDeals, monthlyCommission };
}

export default async function DashboardPage() {
  const session = (await getServerSession(authOptions)) as any;
  const { user } = session;
  const data = await getDashboardData(user.orgId, user.id, user.role);

  const statusMap = Object.fromEntries(
    data.dealsByStatus.map((d: any) => [d.status, d._count.id])
  );

  const totalPipeline = data.monthlyCommission[0]?._sum?.grossAmount ?? 0;

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="text-slate-500 mt-1">Welcome back, {user.email.split("@")[0]}</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <KpiCard
          label="Active Deals"
          value={String((statusMap["DRAFT"] || 0) + (statusMap["PENDING_APPROVAL"] || 0) + (statusMap["APPROVED"] || 0))}
          sublabel="In pipeline"
          color="blue"
        />
        <KpiCard
          label="Pending Approval"
          value={String(data.pendingApprovals)}
          sublabel="Commissions awaiting review"
          color="amber"
        />
        <KpiCard
          label="Overdue Invoices"
          value={String(data.overdueInvoices)}
          sublabel="Require follow-up"
          color="red"
        />
        <KpiCard
          label="Total Commission"
          value={formatCurrency(totalPipeline)}
          sublabel="Approved + Paid"
          color="green"
        />
      </div>

      {/* Charts */}
      <DashboardCharts dealsByStatus={data.dealsByStatus} />

      {/* Recent Deals */}
      <div className="mt-8">
        <h2 className="text-lg font-semibold text-slate-800 mb-4">Recent Deals</h2>
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-6 py-3 text-slate-600 font-medium">Tenant</th>
                <th className="text-left px-6 py-3 text-slate-600 font-medium">Property</th>
                <th className="text-left px-6 py-3 text-slate-600 font-medium">Status</th>
                <th className="text-right px-6 py-3 text-slate-600 font-medium">Commission</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentDeals.map((deal: any) => (
                <tr key={deal.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-4 font-medium text-slate-900">{deal.tenantName}</td>
                  <td className="px-6 py-4 text-slate-600">
                    {deal.property.address}, {deal.property.city}
                  </td>
                  <td className="px-6 py-4">
                    <StatusBadge status={deal.status} />
                  </td>
                  <td className="px-6 py-4 text-right text-slate-700">
                    {deal.commissions[0]
                      ? formatCurrency(deal.commissions[0].grossAmount)
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sublabel,
  color,
}: {
  label: string;
  value: string;
  sublabel: string;
  color: "blue" | "amber" | "red" | "green";
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-700 border-blue-100",
    amber: "bg-amber-50 text-amber-700 border-amber-100",
    red: "bg-red-50 text-red-700 border-red-100",
    green: "bg-green-50 text-green-700 border-green-100",
  };
  return (
    <div className={`rounded-xl border p-6 ${colors[color]}`}>
      <div className="text-sm font-medium opacity-75">{label}</div>
      <div className="text-3xl font-bold mt-1">{value}</div>
      <div className="text-xs opacity-60 mt-1">{sublabel}</div>
    </div>
  );
}

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-600",
  PENDING_APPROVAL: "bg-amber-100 text-amber-700",
  APPROVED: "bg-blue-100 text-blue-700",
  INVOICED: "bg-purple-100 text-purple-700",
  CLOSED: "bg-green-100 text-green-700",
  CANCELLED: "bg-red-100 text-red-600",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`status-badge ${STATUS_COLORS[status] ?? "bg-gray-100 text-gray-600"}`}>
      {status.replace("_", " ")}
    </span>
  );
}
