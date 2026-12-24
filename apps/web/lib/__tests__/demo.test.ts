// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() => ({ goTo: vi.fn(), replacePage: vi.fn(), reloadPage: vi.fn() }));
vi.mock("@/lib/redirect", () => redirect);

import policiesJson from "@/data/policies.json";
import noticesJson from "@/data/notices.json";
import { authConfig, getSession, hasStoredLogin, isLoginAvailable, resetAuthForTests, signIn, storedSub } from "@/lib/auth";
import { contentSecurityPolicy } from "@/lib/csp";
import { currentDate, seoulTodayISO, todayISO } from "@/lib/date";
import { DEMO_SUB, DEMO_TODAY } from "@/lib/demo";
import { DEMO_CONTENT } from "@/lib/demo-seed";
import { ledgerMonth, ledgerPlan } from "@/lib/ledger";
import { calculationScope } from "@/lib/scope";
import { loadAnswers, loadLedger, loadListing, loadProfile, loadSaved, readLocalContent, saveAnsweredKeys, saveAnswers } from "@/lib/storage";
import { buildCalculationSummary } from "@/lib/summary";
import { logout, resetSyncForTests, syncEnabled, syncReady } from "@/lib/sync";
import type { PolicyMeta } from "@/lib/types";
import { sameContent } from "@/lib/user-data";

const fetchMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetSyncForTests();
  resetAuthForTests();
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  // 정식 환경변수가 Vercel 에 남아 있는 상황에서도 데모가 이긴다
  vi.stubEnv("NEXT_PUBLIC_COGNITO_DOMAIN", "perky-test.auth.ap-northeast-2.amazoncognito.com");
  vi.stubEnv("NEXT_PUBLIC_COGNITO_CLIENT_ID", "test-client");
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.test.example");
  vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("데모 — 날짜", () => {
  it("오늘이 데모 날짜에 멈춘다", () => {
    expect(todayISO()).toBe(DEMO_TODAY);
    expect(seoulTodayISO()).toBe(DEMO_TODAY);
    expect(currentDate().getFullYear()).toBe(2026);
  });

  it("데모가 아니면 실제 날짜다", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "");
    expect(Math.abs(currentDate().getTime() - Date.now())).toBeLessThan(5_000);
  });
});

describe("데모 — 체험하기", () => {
  it("서버 없이 예시 사용자로 들어가 돌아갈 화면으로 간다", async () => {
    expect(isLoginAvailable()).toBe(true);
    expect(authConfig()).toBeNull();
    await signIn("/home");
    expect(storedSub()).toBe(DEMO_SUB);
    expect(redirect.goTo).toHaveBeenCalledWith("/home");
    expect(sameContent(readLocalContent(), DEMO_CONTENT)).toBe(true);
    expect(syncEnabled()).toBe(false);
    expect(syncReady()).toBe(true);
    expect(await getSession()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("바깥 주소로는 보내지 않는다", async () => {
    await signIn("https://evil.example");
    expect(redirect.goTo).toHaveBeenCalledWith("/find");
  });

  it("직접 고른 답이 있으면 덮어쓰지 않는다", async () => {
    saveAnswers({ ...loadAnswers(), status: "구직" });
    saveAnsweredKeys(["status"]);
    await signIn("/home");
    expect(loadAnswers().status).toBe("구직");
    expect(loadListing()).toBeNull();
    expect(loadSaved()).toEqual([]);
  });

  it("데모 전에 카카오로 로그인했던 기록은 로그인으로 치지 않는다", () => {
    localStorage.setItem("perky.auth", JSON.stringify({ refreshToken: "real", sub: "7f1c-real" }));
    expect(hasStoredLogin()).toBe(false);
  });

  it("체험을 끝내면 기록을 지우고 처음으로 간다", async () => {
    await signIn("/home");
    await logout();
    expect(hasStoredLogin()).toBe(false);
    expect(loadListing()).toBeNull();
    expect(loadSaved()).toEqual([]);
    expect(redirect.goTo).toHaveBeenLastCalledWith("/");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("데모 — 예시 데이터가 앱 데이터와 맞는다", () => {
  const policies = policiesJson as PolicyMeta[];

  it("관심 · 준비 정책이 모두 있고 데모 날짜에 접수 중이다", () => {
    for (const id of [...DEMO_CONTENT.saved, ...Object.keys(DEMO_CONTENT.checklists), ...Object.keys(DEMO_CONTENT.documentChecks)]) {
      const policy = policies.find((p) => p.id === id);
      expect(policy, id).toBeDefined();
      expect(policy!.applicationStart <= DEMO_TODAY && (policy!.applicationEnd ?? "9999") >= DEMO_TODAY, id).toBe(true);
    }
  });

  it("달력 10월은 다 적혀 있고 11월은 진행 중이다", async () => {
    await signIn("/home");
    const listing = loadListing()!;
    const profile = loadProfile()!;
    const summary = buildCalculationSummary(calculationScope(policies, listing, loadAnswers(), DEMO_TODAY), profile, listing, DEMO_TODAY);
    const plan = ledgerPlan(listing, summary, profile.birthDate);
    const october = ledgerMonth(plan, loadLedger(), "2026-10").lines;
    expect(october.length).toBe(3);
    expect(october.every((l) => l.done && l.amount === l.planned)).toBe(true);
    expect(ledgerMonth(plan, loadLedger(), "2026-11").lines.filter((l) => l.done).length).toBe(1);
  });

  it("청약 공고는 데모 날짜 전에 나온 것만 싣는다", () => {
    for (const n of noticesJson.notices) expect(n.announcedAt! <= DEMO_TODAY, n.id).toBe(true);
  });
});

it("데모의 CSP 는 로그인 · API 주소를 열지 않는다", () => {
  expect(contentSecurityPolicy()).toContain("connect-src 'self';");
});
