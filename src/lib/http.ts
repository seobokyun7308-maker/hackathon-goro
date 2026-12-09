// 화면(브라우저)에서 쓰는 응답 읽기 도우미.
// Vercel은 4.5MB가 넘는 요청을 함수에 닿기 전에 막고 JSON이 아닌 오류 페이지를 돌려주므로, 그 경우도 알기 쉬운 메시지로 바꿉니다.
export async function readJson<T extends object>(r: Response): Promise<T & { message?: string }> {
  if (r.status === 413) return { message: "파일이 너무 큽니다. 배포 서버에서는 한 번에 4MB까지 올릴 수 있으니 나눠서 올리거나 용량을 줄여 주세요." } as T & { message?: string };
  try {
    return (await r.json()) as T & { message?: string };
  } catch {
    return { message: `서버 응답을 읽지 못했습니다 (${r.status}). 잠시 후 다시 시도해 주세요.` } as T & { message?: string };
  }
}
