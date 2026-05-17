import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import DealDetailClient from "@/components/deals/DealDetailClient";

export default async function DealDetailPage({
  params, searchParams,
}: {
  params: { id: string };
  searchParams: Record<string, string | undefined>;
}) {
  const session = (await getServerSession(authOptions)) as any;
  const { user } = session;

  const [deal, orgUsers, auditEvents] = await Promise.all([
    prisma.deal.findFirst({
      where: { id: params.id, property: { orgId: user.orgId } },
      include: {
        property: true,
        broker: { select: { id:true, email:true, licenseNumber:true, stateLicense:true } },
        leaseTerms: true,
        commissions: {
          include: {
            splits: { include: { user: { select: { id:true, email:true, role:true } } } },
            invoices: { select: { id:true, invoiceNumber:true, status:true, totalAmount:true, dueAt:true, paidAt:true } },
            approvedBy: { select: { email:true } },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: { orgId: user.orgId, isActive: true },
      select: { id:true, email:true, role:true },
      orderBy: { email: "asc" },
    }),
    prisma.auditEvent.findMany({
      where: { dealId: params.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { user: { select: { email:true, role:true } } },
    }),
  ]);

  if (!deal) notFound();
  if (user.role === "BROKER" && deal.brokerId !== user.id) notFound();

  return (
    <DealDetailClient
      deal={deal as any}
      user={user}
      orgUsers={orgUsers}
      auditEvents={auditEvents as any}
      activeTab={searchParams.tab ?? "overview"}
      justCreated={searchParams.created === "1"}
    />
  );
}
