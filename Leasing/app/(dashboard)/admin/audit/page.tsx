import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const session = (await getServerSession(authOptions)) as any;
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const page   = Math.max(1, parseInt(searchParams.page ?? "1"));
  const limit  = 50;
  const userId     = searchParams.userId;
  const entityType = searchParams.entityType;
  const dateFrom   = searchParams.dateFrom;
  const dateTo     = searchParams.dateTo;

  const where: any = { user: { orgId: session.user.orgId } };
  if (userId)     where.userId     = userId;
  if (entityType) where.entityType = entityType;
  if (dateFrom || dateTo) {
    where.createdAt = {};
    if (dateFrom) where.createdAt.gte = new Date(dateFrom);
    if (dateTo)   where.createdAt.lte = new Date(dateTo + "T23:59:59Z");
  }

  const [events, total, orgUsers] = await Promise.all([
    prisma.auditEvent.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: { user: { select: { email: true, role: true } } },
    }),
    prisma.auditEvent.count({ where }),
    prisma.user.findMany({
      where: { orgId: session.user.orgId },
      select: { id: true, email: true },
      orderBy: { email: "asc" },
    }),
  ]);

  const totalPages = Math.ceil(total / limit);

  const entityTypes = ["Auth","Deal","Commission","Invoice","Payment","LeaseTerms"];

  const EVENT_COLOR: Record<string,string> = {
    LOGIN_SUCCESS:    "text-green-600",
    LOGIN_FAILED:     "text-red-600",
    LOGOUT:           "text-slate-500",
    DEAL_CREATED:     "text-blue-600",
    DEAL_UPDATED:     "text-blue-500",
    DEAL_SUBMITTED:   "text-amber-600",
    DEAL_APPROVED:    "text-green-600",
    INVOICE_CREATED:  "text-purple-600",
    INVOICE_SENT:     "text-blue-600",
    PAYMENT_RECORDED: "text-green-600",
    SPLITS_UPDATED:   "text-indigo-600",
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Audit Log</h1>
        <p className="text-slate-500 text-sm mt-0.5">{total.toLocaleString()} events — INSERT-ONLY, immutable record</p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 mb-6">
        <form className="flex flex-wrap gap-3">
          <select name="userId" defaultValue={userId ?? ""}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
            <option value="">All Users</option>
            {orgUsers.map(u => <option key={u.id} value={u.id}>{u.email}</option>)}
          </select>
          <select name="entityType" defaultValue={entityType ?? ""}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
            <option value="">All Entity Types</option>
            {entityTypes.map(et => <option key={et} value={et}>{et}</option>)}
          </select>
          <input type="date" name="dateFrom" defaultValue={dateFrom}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <input type="date" name="dateTo" defaultValue={dateTo}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <button type="submit"
            className="px-4 py-2 text-sm font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors">
            Filter
          </button>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="text-left px-5 py-3 text-slate-500 font-medium">Timestamp</th>
              <th className="text-left px-5 py-3 text-slate-500 font-medium">User</th>
              <th className="text-left px-5 py-3 text-slate-500 font-medium">Event</th>
              <th className="text-left px-5 py-3 text-slate-500 font-medium">Entity</th>
              <th className="text-left px-5 py-3 text-slate-500 font-medium">IP</th>
              <th className="text-left px-5 py-3 text-slate-500 font-medium">Payload</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {events.map((ev: any) => (
              <tr key={ev.id} className="hover:bg-slate-50">
                <td className="px-5 py-3 text-xs text-slate-500 font-mono whitespace-nowrap">
                  {new Date(ev.createdAt).toLocaleString("en-US", { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit", second:"2-digit" })}
                </td>
                <td className="px-5 py-3">
                  <div className="text-slate-700 text-xs">{ev.user.email.split("@")[0]}</div>
                  <div className="text-slate-400 text-xs">{ev.user.role}</div>
                </td>
                <td className="px-5 py-3">
                  <span className={`text-xs font-semibold font-mono ${EVENT_COLOR[ev.eventType] ?? "text-slate-600"}`}>
                    {ev.eventType}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{ev.entityType}</span>
                  <div className="text-slate-400 font-mono text-xs mt-0.5 truncate max-w-24">{ev.entityId.slice(0,12)}…</div>
                </td>
                <td className="px-5 py-3 text-xs text-slate-400 font-mono">{ev.ipAddress ?? "—"}</td>
                <td className="px-5 py-3">
                  <details className="text-xs">
                    <summary className="text-slate-400 hover:text-slate-600 cursor-pointer select-none">view</summary>
                    <pre className="mt-1 text-xs bg-slate-900 text-green-400 rounded p-2 max-w-xs overflow-auto">
                      {JSON.stringify(ev.payload, null, 2)}
                    </pre>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-4 border-t border-slate-100 bg-slate-50">
            <span className="text-sm text-slate-500">Page {page} of {totalPages} · {total.toLocaleString()} total events</span>
            <div className="flex gap-2">
              {page > 1 && (
                <a href={`?page=${page-1}${userId?`&userId=${userId}`:""}${entityType?`&entityType=${entityType}`:""}`}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-white">← Prev</a>
              )}
              {page < totalPages && (
                <a href={`?page=${page+1}${userId?`&userId=${userId}`:""}${entityType?`&entityType=${entityType}`:""}`}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-white">Next →</a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
