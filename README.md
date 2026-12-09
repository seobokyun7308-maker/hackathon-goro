# Hackathon Goro

Next.js · TypeScript · Tailwind CSS · Prisma (SQLite)

## 시작하기

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run dev
```

http://localhost:3000 에서 확인합니다. DB 연결 상태는 `/api/health`에서 볼 수 있습니다.

## 명령어

| 명령어 | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` | 프로덕션 빌드 |
| `npm run lint` | ESLint 검사 |
| `npm run typecheck` | 타입 검사 |
| `npm run db:migrate` | 스키마 변경을 DB에 반영 |
| `npm run db:generate` | Prisma Client 재생성 |
| `npm run db:studio` | DB 내용을 브라우저에서 보기 |

`prisma/schema.prisma`를 수정한 뒤에는 `npm run db:migrate`와 `npm run db:generate`를 실행하세요.
