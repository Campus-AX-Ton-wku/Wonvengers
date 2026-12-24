/**
 * 포트폴리오 데모 (docs/기획/2026-12-25-체험-모드.md). NEXT_PUBLIC_DEMO=1 로 빌드하면 켜진다.
 *
 * 로그인 서버(AWS)를 내린 뒤에도 홈 · 주거비 달력 · 관심 · 알림함 · 내 정보를 볼 수 있게, 카카오 로그인 대신
 * [체험하기]로 예시 사용자가 된다. 기록은 이 브라우저에만 남고 서버를 부르지 않는다. 오늘은 DEMO_TODAY 로
 * 고정한다 — 실제 날짜로 두면 시간이 갈수록 지원금이 모두 마감으로 보인다.
 *
 * apps/api 가 lib/date.ts 를 거쳐 이 파일을 묶는다 — '@/' 경로와 브라우저 API 를 쓰지 않는다.
 */

/** 데모의 오늘(서울). 발표일 */
export const DEMO_TODAY = "2026-11-28";
export const DEMO_TODAY_LABEL = "2026년 11월 28일";
/** 예시 사용자. 실제 Cognito sub(UUID)와 겹치지 않는다 */
export const DEMO_SUB = "demo-user";

/** Next 는 process.env.NEXT_PUBLIC_* 를 빌드 때 글자 그대로 바꿔 넣는다 — 이 줄의 모양을 바꾸지 말 것. */
export function isDemo(): boolean {
  return process.env.NEXT_PUBLIC_DEMO === "1";
}
