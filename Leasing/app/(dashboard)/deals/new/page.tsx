import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import DealCreationWizard from "@/components/forms/DealCreationWizard";
import Link from "next/link";

export default async function NewDealPage() {
  const session = (await getServerSession(authOptions)) as any;
  const { user } = session;

  const [properties, orgUsers] = await Promise.all([
    prisma.property.findMany({
      where: { orgId: user.orgId },
      select: { id:true, address:true, city:true, state:true, zip:true, propertyType:true, landlordName:true, landlordEmail:true },
      orderBy: { address: "asc" },
    }),
    prisma.user.findMany({
      where: { orgId: user.orgId, isActive: true },
      select: { id:true, email:true, role:true },
      orderBy: { email: "asc" },
    }),
  ]);

  return (
    <div style={{ maxWidth: 940 }}>
      <div style={{ marginBottom: 24 }}>
        <div style={{ display:"flex", alignItems:"center", gap:6, fontSize:12.5, color:"var(--ink-4)", marginBottom:10 }}>
          <Link href="/deals" style={{ color:"var(--ink-3)", textDecoration:"none" }}>Deals</Link>
          <span style={{ color:"var(--border-2)" }}>/</span>
          <span style={{ color:"var(--ink-2)" }}>New Deal</span>
        </div>
        <h1 style={{ fontFamily:"var(--font-sans)", fontSize:22, fontWeight:600, color:"var(--ink)", margin:0 }}>
          Create New Deal
        </h1>
        <p style={{ fontSize:13, color:"var(--ink-4)", marginTop:4 }}>
          Complete all three steps to create and submit your deal for approval.
        </p>
      </div>
      <DealCreationWizard properties={properties as any} orgUsers={orgUsers} />
    </div>
  );
}
