import { DEMO_TODAY_LABEL, isDemo } from "@/lib/demo";

/** 데모 빌드에서만 맨 위에 한 줄 — 날짜가 멈춰 있고 실제 신청용이 아니라는 것을 모든 화면에서 알린다. 스크롤하면 올라간다. */
export function DemoBar() {
  if (!isDemo()) return null;
  return (
    <p className="flex h-8 items-center justify-center bg-brand-50 px-4 text-xs font-bold text-brand-800">
      {DEMO_TODAY_LABEL} 기준 데모 · 실제 신청용이 아니에요
    </p>
  );
}
