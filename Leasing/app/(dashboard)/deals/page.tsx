import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { canViewAllDeals } from "@/lib/rbac";

function $c(n: number) {
  return n.toLocaleString("en-US", { style:"currency", currency:"USD", minimumFractionDigits:0, maximumFractionDigits:0 });
}
function dt(d: Date | string) {
  return new Date(d).toLocaleDateString("en-US", { month:"short", day:"numeric", year:"numeric" });
}

const STATUS_BADGE: Record<string,string> = {
  DRAFT:"badge-draft", PENDING_APPROVAL:"badge-pending", APPROVED:"badge-approved",
  INVOICED:"badge-invoiced", CLOSED:"badge-closed", CANCELLED:"badge-cancelled",
};

export default async function DealsPage({ searchParams }: { searchParams: Record<string, string|undefined> }) {
  const session = (await getServerSession(authOptions)) as any;
  const { user } = session;

  const status  = searchParams.status as any;
  const search  = searchParams.search;
  const page    = Math.max(1, parseInt(searchParams.page ?? "1"));
  const limit   = 25;
  const skip    = (page - 1) * limit;

  const where: any = { property: { orgId: user.orgId } };
  if (!canViewAllDeals(user.role)) where.brokerId = user.id;
  if (status)  where.status = status;
  if (search) {
    where.OR = [
      { tenantName: { contains: search, mode:"insensitive" } },
      { property: { address: { contains: search, mode:"insensitive" } } },
    ];
  }

  const [deals, total, counts] = await Promise.all([
    prisma.deal.findMany({
      where, skip, take:limit, orderBy:{ updatedAt:"desc" },
      include: {
        property:   { select:{ address:true, city:true, state:true, propertyType:true } },
        broker:     { select:{ email:true } },
        leaseTerms: { select:{ totalLeaseValue:true, monthlyBaseRent:true } },
        commissions:{ select:{ grossAmount:true, status:true } },
      },
    }),
    prisma.deal.count({ where }),
    prisma.deal.groupBy({ by:["status"], where:{ property:{ orgId:user.orgId } }, _count:{ id:true } }),
  ]);

  const totalPages = Math.ceil(total / limit);
  const countMap = Object.fromEntries(counts.map((c: any) => [c.status, c._count.id]));
  const statuses = ["DRAFT","PENDING_APPROVAL","APPROVED","INVOICED","CLOSED","CANCELLED"];

  return (
    <div style={{ maxWidth:1100 }}>
      {/* Header */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
        <div>
          <h1 style={{ fontSize:20, fontWeight:600, color:"var(--ink)", margin:0 }}>Deals</h1>
          <p style={{ fontSize:13, color:"var(--ink-4)", marginTop:3 }}>
            {total.toLocaleString()} deal{total!==1?"s":""}{status ? ` · ${status.replace("_"," ")}` : ""}
          </p>
        </div>
        <Link href="/deals/new" style={{ textDecoration:"none" }}
          className="lp-btn lp-btn-primary">
          + New Deal
        </Link>
      </div>

      {/* Status filter */}
      <div style={{ display:"flex", gap:6, marginBottom:18, flexWrap:"wrap" }}>
        <Link href="/deals" style={{ textDecoration:"none" }}
          className={`lp-btn lp-btn-sm ${!status ? "lp-btn-primary" : "lp-btn-secondary"}`}>
          All <span style={{ marginLeft:4, opacity:0.7 }}>{Object.values(countMap).reduce((a:any,b:any)=>a+b,0)}</span>
        </Link>
        {statuses.map(s => countMap[s] > 0 && (
          <Link key={s} href={`/deals?status=${s}`} style={{ textDecoration:"none" }}
            className={`lp-btn lp-btn-sm ${status===s ? "lp-btn-primary" : "lp-btn-secondary"}`}>
            {s.replace("_"," ")} <span style={{ marginLeft:4, opacity:0.7 }}>{countMap[s]}</span>
          </Link>
        ))}
      </div>

      {/* Search */}
      <form style={{ marginBottom:16 }}>
        {status && <input type="hidden" name="status" value={status} />}
        <div style={{ display:"flex", gap:8 }}>
          <input name="search" defaultValue={search} className="lp-input" style={{ maxWidth:320 }}
            placeholder="Search tenant, address…" />
          <button type="submit" className="lp-btn lp-btn-secondary lp-btn-sm">Search</button>
          {search && <Link href={`/deals${status?`?status=${status}`:""}`} className="lp-btn lp-btn-ghost lp-btn-sm" style={{ textDecoration:"none" }}>Clear</Link>}
        </div>
      </form>

      {/* Table */}
      <div style={{ background:"var(--surface)", border:"1px solid var(--border)", borderRadius:10, overflow:"hidden" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Tenant / Property</th>
              <th>Status</th>
              {canViewAllDeals(user.role) && <th>Broker</th>}
              <th style={{ textAlign:"right" }}>Lease Value</th>
              <th style={{ textAlign:"right" }}>Commission</th>
              <th style={{ textAlign:"right" }}>Updated</th>
            </tr>
          </thead>
          <tbody>
            {deals.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign:"center", padding:"48px 0", color:"var(--ink-4)" }}>
                  No deals found.{!status && !search && (
                    <> <Link href="/deals/new" style={{ color:"var(--accent)" }}>Create your first deal →</Link></>
                  )}
                </td>
              </tr>
            )}
            {deals.map((deal: any) => (
              <tr key={deal.id}>
                <td>
                  <Link href={`/deals/${deal.id}`} style={{ textDecoration:"none" }}>
                    <div style={{ fontSize:13.5, fontWeight:600, color:"var(--ink)", marginBottom:2 }}>{deal.tenantName}</div>
                    <div style={{ fontSize:12, color:"var(--ink-4)" }}>
                      {deal.property.address}, {deal.property.city}
                      <span style={{ marginLeft:8, fontSize:10.5, background:"var(--surface-3)", padding:"1px 6px", borderRadius:3, color:"var(--ink-3)" }}>
                        {deal.property.propertyType}
                      </span>
                    </div>
                  </Link>
                </td>
                <td>
                  <span className={`badge ${STATUS_BADGE[deal.status] ?? "badge-draft"}`}>
                    {deal.status.replace("_"," ")}
                  </span>
                </td>
                {canViewAllDeals(user.role) && (
                  <td style={{ fontSize:12.5, color:"var(--ink-3)" }}>
                    {deal.broker.email.split("@")[0]}
                  </td>
                )}
                <td className="td-num">
                  {deal.leaseTerms ? $c(deal.leaseTerms.totalLeaseValue) : <span style={{ color:"var(--ink-4)" }}>—</span>}
                </td>
                <td className="td-num">
                  {deal.commissions[0] ? (
                    <span style={{ fontWeight:600, color:deal.commissions[0].status==="PAID"?"var(--green)":undefined }}>
                      {$c(deal.commissions[0].grossAmount)}
                    </span>
                  ) : <span style={{ color:"var(--ink-4)" }}>—</span>}
                </td>
                <td className="td-num" style={{ fontSize:12, color:"var(--ink-4)", fontFamily:"var(--font-mono)" }}>
                  {dt(deal.updatedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"12px 16px", borderTop:"1px solid var(--border)", background:"var(--surface-2)" }}>
            <span style={{ fontSize:12.5, color:"var(--ink-4)" }}>Page {page} of {totalPages} · {total} deals</span>
            <div style={{ display:"flex", gap:6 }}>
              {page > 1 && (
                <Link href={`/deals?page=${page-1}${status?`&status=${status}`:""}${search?`&search=${search}`:""}`}
                  className="lp-btn lp-btn-secondary lp-btn-sm" style={{ textDecoration:"none" }}>← Prev</Link>
              )}
              {page < totalPages && (
                <Link href={`/deals?page=${page+1}${status?`&status=${status}`:""}${search?`&search=${search}`:""}`}
                  className="lp-btn lp-btn-secondary lp-btn-sm" style={{ textDecoration:"none" }}>Next →</Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
