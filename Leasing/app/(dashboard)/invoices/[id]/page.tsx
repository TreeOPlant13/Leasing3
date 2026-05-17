import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import InvoiceDetailClient from "@/components/invoices/InvoiceDetailClient";
import { generatePortalToken } from "@/lib/s3";

export default async function InvoiceDetailPage({ params }: { params: { id: string } }) {
  const session = (await getServerSession(authOptions)) as any;
  const { user } = session;

  const invoice = await prisma.invoice.findFirst({
    where: { id: params.id, commission: { deal: { property: { orgId: user.orgId } } } },
    include: {
      lineItems: true,
      payments: { orderBy: { receivedAt: "desc" } },
      commission: {
        include: {
          deal: { include: { property: true, broker: { select: { email: true, licenseNumber: true } } } },
          splits: { include: { user: { select: { email: true } } } },
        },
      },
    },
  });

  if (!invoice) notFound();

  const portalToken = generatePortalToken(invoice.invoiceNumber);
  const portalUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/invoice/${invoice.invoiceNumber}/${portalToken}`;

  return (
    <InvoiceDetailClient
      invoice={invoice as any}
      user={user}
      portalUrl={portalUrl}
    />
  );
}
