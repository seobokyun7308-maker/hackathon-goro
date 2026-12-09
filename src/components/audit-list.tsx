import { dateTime } from "@/lib/const";
import { fieldLabel } from "@/lib/fields";
import type { Log } from "./records";

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "(없음)" : v === true ? "예" : v === false ? "아니오" : String(v));

export function AuditList({ list }: { list: Log[] }) {
  if (!list.length) return <p className="empty">기록이 없습니다.</p>;
  return (
    <table className="tbl"><thead><tr><th>일시</th><th>작업자</th><th>작업</th><th>대상</th><th>변경 내용</th></tr></thead>
      <tbody>{list.map((l) => {
        const d: unknown = l.detail ? JSON.parse(l.detail) : null;
        const diff = Array.isArray(d) ? (d as { field: string; from: unknown; to: unknown }[]) : [];
        return <tr key={l.id}><td className="tabular-nums">{dateTime(l.createdAt)}</td><td>{l.userName}</td><td>{l.action}</td><td>{l.summary}</td>
          <td className="!whitespace-normal text-xs text-slate-600">{diff.map((x) => <p key={x.field}><b>{fieldLabel(x.field)}</b> {show(x.from)} → {show(x.to)}</p>)}</td></tr>;
      })}</tbody></table>
  );
}
