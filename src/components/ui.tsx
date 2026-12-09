// 서버·클라이언트 어디서나 쓰는 표시용 부품
const TONE: Record<string, string> = {
  예정: "bg-slate-100 text-slate-600", 자료수집중: "bg-blue-100 text-blue-700", 작업중: "bg-orange-100 text-orange-700", 검토중: "bg-purple-100 text-purple-700",
  신고완료: "bg-green-100 text-green-700", 제출완료: "bg-emerald-700 text-white", 보완요청: "bg-amber-100 text-amber-800", 지연: "bg-red-600 text-white", 해당없음: "bg-slate-50 text-slate-400",
  긴급: "bg-red-600 text-white", 중요: "bg-amber-100 text-amber-800", 일반: "bg-slate-100 text-slate-600",
  미처리: "bg-red-100 text-red-700", 처리중: "bg-orange-100 text-orange-700", 처리완료: "bg-green-100 text-green-700",
  거래중: "bg-green-100 text-green-700", 사용중지: "bg-amber-100 text-amber-800", 폐업: "bg-slate-200 text-slate-600", 해지: "bg-slate-200 text-slate-600",
};
export function Badge({ children, tone }: { children: string; tone?: string }) {
  return <span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${TONE[tone ?? children] ?? "bg-slate-100 text-slate-600"}`}>{children}</span>;
}
export const Status = ({ s }: { s: string | null }) => (s ? <Badge>{s}</Badge> : <span className="text-slate-300">-</span>);

export function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={wide ? "col-span-full block" : "block"}><span className="lbl">{label}</span>{children}</label>;
}
type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { label: string; wide?: boolean };
export function Input({ label, wide, ...p }: InputProps) {
  return <Field label={label} wide={wide}><input className="input" autoComplete="off" {...p} /></Field>;
}
export function Text({ label, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return <Field label={label} wide><textarea className="input" rows={3} {...p} /></Field>;
}
export type Opt = string | { value: string | number; label: string };
export function Select({ label, options, empty, wide, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: readonly Opt[]; empty?: string; wide?: boolean }) {
  return <Field label={label} wide={wide}><select className="input" {...p}><Options options={options} empty={empty} /></select></Field>;
}
export function Options({ options, empty }: { options: readonly Opt[]; empty?: string }) {
  return <>
    {empty !== undefined && <option value="">{empty}</option>}
    {options.map((o) => (typeof o === "string" ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
  </>;
}
export const toOpts = (l: { id: number; name: string; code?: string | null }[]) => l.map((x) => ({ value: x.id, label: x.code ? `${x.name} (${x.code})` : x.name }));

export function Card({ title, right, children, pad = true }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; pad?: boolean }) {
  return (
    <section className="card min-w-0">
      {title && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5"><h2 className="h2">{title}</h2><div className="flex gap-1.5">{right}</div></div>}
      <div className={pad ? "p-4" : "overflow-x-auto"}>{children}</div>
    </section>
  );
}
export function Head({ title, desc, children }: { title: string; desc?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="h1">{title}</h1>{desc && <p className="mt-0.5 text-xs text-slate-500">{desc}</p>}</div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
