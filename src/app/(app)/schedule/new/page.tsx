import { generateFilings } from "@/app/actions/filings";
import { ClientPicker } from "@/components/filings";
import { ActionForm } from "@/components/forms";
import { Card, Head, Input, Options, Select } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { eligible, isTaxType, KINDS, PERIODS, suggestDue, TAX, TAX_TYPES, today } from "@/lib/const";
import { prisma } from "@/lib/prisma";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("schedule.edit");
  const sp = await searchParams;
  const type = isTaxType(sp.type) ? sp.type : "VAT", year = Number(sp.year) || Number(today().slice(0, 4));
  const period = PERIODS[type].includes(sp.period ?? "") ? sp.period! : PERIODS[type][0], kind = KINDS[type].includes(sp.kind ?? "") ? sp.kind! : KINDS[type][0];
  const key = { taxType: type, year, period, kind };
  const [clients, existing, sched] = await Promise.all([
    prisma.client.findMany({ where: { deletedAt: null, status: "거래중" }, orderBy: { name: "asc" } }),
    prisma.taxFiling.findMany({ where: key, select: { clientId: true } }),
    prisma.taxSchedule.findUnique({ where: { taxType_year_period_kind: key } }),
  ]);
  const have = new Set(existing.map((f) => f.clientId)), owners = new Set<string>();
  // 종합소득세는 사람 기준이므로 대표자가 같은 사업장은 한 곳만 추천합니다.
  if (type === "INCOME") for (const c of clients) if (c.ownerGroup && have.has(c.id)) owners.add(c.ownerGroup);
  const rows = clients.map((c) => {
    const dup = !!c.bizNo && !c.bizNoKey;
    let on = eligible(c, type, period) && !dup && !have.has(c.id), hint = dup ? "사업자번호 중복" : "";
    if (type === "INCOME" && c.ownerGroup && !have.has(c.id)) {
      if (owners.has(c.ownerGroup)) { on = false; hint = "대표자 동일"; } else if (on) owners.add(c.ownerGroup);
    }
    return { id: c.id, name: c.name, code: c.code, info: [c.entity, c.taxKind ?? "과세유형 미확인"].filter(Boolean).join(" · "), on, done: have.has(c.id), hint };
  });
  return <>
    <Head title="신고일정 자동 등록" desc="신고 종류를 고르면 대상 거래처와 기한이 제안됩니다. 확인 후 등록하세요." />
    <div className="space-y-3">
      <Card title="1. 신고 선택">
        <form className="flex flex-wrap items-end gap-3">
          <label><span className="lbl">신고 종류</span><select name="type" className="input" defaultValue={type}><Options options={TAX_TYPES.map((t) => ({ value: t, label: TAX[t] }))} /></select></label>
          <Input label="귀속연도" name="year" type="number" min={2000} max={2100} defaultValue={year} />
          <Select key={type + "p"} label="과세기간" name="period" defaultValue={period} options={PERIODS[type]} /><Select key={type + "k"} label="구분 / 명세서 종류" name="kind" defaultValue={kind} options={KINDS[type]} />
          <button className="btn">적용</button>
        </form>
        <p className="mt-2 text-xs text-slate-500">신고 종류를 바꾼 뒤에는 &lsquo;적용&rsquo;을 눌러야 과세기간 목록이 바뀝니다.</p>
      </Card>
      <Card title={`2. ${TAX[type]} ${year}년 ${period} · ${kind}`}>
        <ActionForm key={Object.values(key).join() + existing.length} action={generateFilings} submit="선택한 거래처에 등록">
          {Object.entries(key).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Input label="법정 신고기한" name="dueDate" type="date" required defaultValue={sched?.dueDate ?? suggestDue(type, year, period, kind)} /><Input label="내부 마감일 (선택)" name="internalDue" type="date" defaultValue={sched?.internalDue ?? ""} />
          <p className="col-span-full rounded bg-amber-50 px-3 py-2 text-xs text-amber-800">기한은 제안값입니다. 공휴일, 성실신고 대상, 12월 이외 결산 법인, 기한 연장은 직접 수정해 주세요.{(type === "WITHHOLD" || type === "STATEMENT") && " 원천세·지급명세서 대상 여부는 엑셀에 없으므로 거래처를 직접 선택해야 합니다. 거래처 기본정보에 '대상: 예'로 저장해 두면 다음부터 자동 선택됩니다."}</p>
          <ClientPicker rows={rows} />
        </ActionForm>
      </Card>
    </div>
  </>;
}
