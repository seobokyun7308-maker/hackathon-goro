import Link from "next/link";
import { NoteButton, NoteList } from "@/components/records";
import { Card, Head, Options } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { can, LEVELS, textMatch } from "@/lib/const";
import { prisma } from "@/lib/prisma";
import { getClientOptions } from "@/lib/queries";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const { level = "", q = "" } = await searchParams, editable = can(u.role, "consult.edit");
  const list = (await prisma.clientSpecialNote.findMany({ where: { client: { deletedAt: null }, level: level || undefined }, include: { user: { select: { name: true } }, client: { select: { name: true } } } }))
    .filter((n) => !q || [n.title, n.content, n.client.name].some((v) => textMatch(v, q)));
  return <>
    <Head title="특이사항 관리">{editable && <NoteButton clientId={null} clients={await getClientOptions()} />}</Head>
    <form className="card mb-3 flex flex-wrap gap-2 p-3">
      <select name="level" className="input input-auto" aria-label="중요도" defaultValue={level}><Options empty="중요도 전체" options={LEVELS} /></select>
      <input name="q" type="search" className="input w-auto flex-1" placeholder="제목·내용·거래처 검색" defaultValue={q} /><button className="btn btn-primary">검색</button><Link href="/notes" className="btn">초기화</Link>
    </form>
    <Card title={`특이사항 ${list.length}건`} pad={false}><NoteList list={list} editable={editable} /></Card>
  </>;
}
