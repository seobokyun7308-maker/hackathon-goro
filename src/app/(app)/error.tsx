"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div className="card p-8 text-center"><p className="mb-4">화면을 불러오지 못했습니다.</p><button className="btn btn-primary" onClick={reset}>다시 시도</button></div>;
}
