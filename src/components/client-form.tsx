"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { markViewed, saveClient } from "@/app/actions/clients";
import { CLIENT_STATUSES, fmtBiz, TAX_KIND_OPTIONS } from "@/lib/const";
import { Input, Select, Text, toOpts } from "./ui";

const YN = [{ value: "Y", label: "예" }, { value: "N", label: "아니오" }];
const yn = (v: boolean | null | undefined) => (v == null ? "" : v ? "Y" : "N");
type C = {
  id: number; code: string | null; name: string; bizNo: string | null; corpNo: string | null; ceo: string | null; entity: string | null; taxKind: string | null; zip: string | null; address: string | null;
  bizType: string | null; bizItem: string | null; openDate: string | null; closeDate: string | null; taxOffice: string | null; phone: string | null; mobile: string | null; fax: string | null; email: string | null;
  contactName: string | null; contactPhone: string | null; bookkeeping: boolean | null; bookkeepStart: string | null; withholding: boolean | null; status: string; note: string | null;
};

/** 거래처 기본정보. 기존 거래처는 입력 후 칸을 벗어나거나 선택을 바꾸면 자동 저장됩니다. */
export function ClientForm({ c, staff, staffId, editable }: { c?: C; staff: { id: number; name: string }[]; staffId?: number | null; editable: boolean }) {
  const ref = useRef<HTMLFormElement>(null), saved = useRef(""), queue = useRef<Promise<void>>(Promise.resolve());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const snap = () => JSON.stringify([...new FormData(ref.current!)]);
  useEffect(() => { saved.current = snap(); }, []);

  const save = () => {
    queue.current = queue.current.then(async () => {
      if (!ref.current) return;
      const now = snap();
      if (c && now === saved.current) { setMsg({ ok: true, text: "변경된 내용이 없습니다." }); return; }
      setMsg({ ok: true, text: "저장 중…" });
      try {
        const r = await saveClient(c?.id ?? null, new FormData(ref.current));
        if (r.ok) saved.current = now;
        setMsg({ ok: r.ok, text: r.message ?? "" });
        if (r.ok && !c) router.push(`/clients/${r.id}`);
      } catch {
        setMsg({ ok: false, text: "저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요." });
      }
    });
  };
  const i = (name: keyof C, label: string, p: object = {}) => <Input label={label} name={name} defaultValue={String(c?.[name] ?? "")} {...p} />;
  return (
    <form ref={ref} onSubmit={(e) => { e.preventDefault(); save(); }} onChange={(e) => { if (c && editable && e.target instanceof HTMLSelectElement) save(); }} onBlur={() => { if (c && editable && snap() !== saved.current) save(); }}>
      <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {i("code", "거래처 코드")}{i("name", "상호명 *", { required: true })}
        <Input label="사업자등록번호" name="bizNo" defaultValue={fmtBiz(c?.bizNo)} placeholder="000-00-00000" />{i("ceo", "대표자명")}
        <Select label="법인/개인" name="entity" defaultValue={c?.entity ?? ""} empty="미확인" options={["개인", "법인"]} />
        {i("corpNo", "법인등록번호 (법인만)")}
        <Select label="과세유형 (일반/간이/면세)" name="taxKind" defaultValue={c?.taxKind ?? ""} empty="미확인" options={TAX_KIND_OPTIONS} />{i("taxOffice", "관할세무서")}
        {i("bizType", "업태")}{i("bizItem", "종목")}{i("openDate", "개업일", { type: "date" })}{i("closeDate", "폐업일", { type: "date" })}
        {i("phone", "전화번호")}{i("mobile", "휴대전화")}{i("fax", "팩스")}{i("email", "이메일")}
        {i("contactName", "거래처 담당자")}{i("contactPhone", "담당자 연락처")}
        <Select label="담당 직원" name="staffId" defaultValue={staffId ?? ""} empty="미지정" options={toOpts(staff)} />
        <Select label="계약 상태" name="status" defaultValue={c?.status ?? "거래중"} options={CLIENT_STATUSES} />
        <Select label="기장 여부" name="bookkeeping" defaultValue={yn(c?.bookkeeping)} empty="미확인" options={YN} />{i("bookkeepStart", "기장 시작일", { type: "date" })}
        <Select label="원천세·지급명세서 대상" name="withholding" defaultValue={yn(c?.withholding)} empty="미확인" options={YN} />{i("zip", "우편번호")}
        {i("address", "사업장 주소", { wide: true })}
        <Text label="비고" name="note" defaultValue={c?.note ?? ""} />
      </fieldset>
      {editable && <div className="mt-4 flex items-center justify-end gap-3">
        <span role="status" className={`text-sm ${msg?.ok === false ? "text-red-600" : "text-slate-500"}`}>{msg?.text ?? (c ? "칸을 벗어나면 자동 저장됩니다." : "")}</span>
        <button className="btn btn-primary">{c ? "저장" : "거래처 등록"}</button>
      </div>}
    </form>
  );
}

export function MarkViewed({ id }: { id: number }) {
  useEffect(() => { void markViewed(id); }, [id]);
  return null;
}
