import Link from "next/link";
export default function NotFound() {
  return <div className="card p-8 text-center"><p className="mb-4">찾을 수 없거나 볼 권한이 없는 화면입니다.</p><Link href="/" className="btn btn-primary">통합검색으로</Link></div>;
}
