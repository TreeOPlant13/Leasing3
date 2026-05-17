import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import PipelineCharts from "@/components/charts/PipelineCharts";

async function getPipelineData(orgId: string, userId: string, role: string) {
  const where: any = { property: { orgId } };
  if (role === "BROKER") where.brokerId = userId;

  const [dealsByStatus, commissionByMonth, topBrokers] = await Promise.all([
    prisma.deal.groupBy({
      by: ["status"],
      where,
      _count: { id: true },
    }),

    // Monthly commission revenue (last 12 months)
    prisma.$queryRaw<Array<{ month: string; total: number }>>`
      SELECT
        to_char(date_trunc('month', c."approvedAt"), 'Mon YYYY') as month,
        COALESCE(SUM(c."grossAmount"), 0)::float as total
      FROM "Commission" c
      JOIN "Deal" d ON d.id = c."dealId"
      JOIN "Property" p ON p.id = d."propertyId"
      WHERE p."orgId" = ${orgId}
        AND c.status IN ('APPROVED', 'PAID')
        AND c."approvedAt" >= NOW() - INTERVAL '12 months'
      GROUP BY date_trunc('month', c."approvedAt")
      ORDER BY date_trunc('month', c."approvedAt")
    `,

    // Top brokers by closed deals (admin/senior only)
    role !== "BROKER"
      ? prisma.deal.groupBy({
          by: ["brokerId"],
          where: { property: { orgId }, status: "CLOSED" },
          _count: { id: true },
          orderBy: { _count: { id: "desc" } },
          take: 5,
        })
      : Promise.resolve([]),
  ]);

  // Enrich top brokers with email
  const enrichedBrokers = await Promise.all(
    (topBrokers as any[]).map(async (b) => {
      const user = await prisma.user.findUnique({
        where: { id: b.brokerId },
        select: { email: true },
      });
      return { email: user?.email ?? b.brokerId, count: b._count.id };
    })
  );

  return { dealsByStatus, commissionByMonth, topBrokers: enrichedBrokers };
}

export default async function PipelinePage() {
  const session = (await getServerSession(authOptions)) as any;
  const { user } = session;
  const data = await getPipelineData(user.orgId, user.id, user.role);

  const totalDeals = data.dealsByStatus.reduce((s: number, d: any) => s + d._count.id, 0);
  const totalRevenue = (data.commissionByMonth as any[]).reduce((s, m) => s + m.total, 0);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Pipeline Report</h1>
        <p className="text-slate-500 text-sm mt-0.5">
          {totalDeals} deals · {formatCurrency(totalRevenue)} in commission revenue (last 12 months)
        </p>
      </div>

      <PipelineCharts
        dealsByStatus={data.dealsByStatus}
        commissionByMonth={data.commissionByMonth as any}
        topBrokers={data.topBrokers}
      />
    </div>
  );
}
