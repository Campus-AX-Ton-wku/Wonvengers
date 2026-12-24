// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KakaoButton } from "@/app/components";
import { DemoBar } from "@/app/components/DemoBar";
import AccountPage from "@/app/account/page";
import { DEMO_SUB } from "@/lib/demo";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_DEMO", "1"));
afterEach(() => vi.unstubAllEnvs());

it("카카오 버튼 대신 [체험하기]를 그린다", () => {
  render(<KakaoButton onClick={() => {}}>카카오로 로그인</KakaoButton>);
  expect(screen.getByRole("button", { name: "체험하기" })).toBeTruthy();
  expect(screen.queryByText(/카카오/)).toBeNull();
});

it("기준 날짜를 맨 위에 알린다 — 데모일 때만", () => {
  const { unmount } = render(<DemoBar />);
  expect(screen.getByText(/2026년 11월 28일 기준 데모/)).toBeTruthy();
  unmount();
  vi.stubEnv("NEXT_PUBLIC_DEMO", "");
  render(<DemoBar />);
  expect(screen.queryByText(/기준 데모/)).toBeNull();
});

it("내 정보에는 [체험 끝내기]만 있고 회원 탈퇴 · 동의 버튼이 없다", async () => {
  localStorage.setItem("perky.auth", JSON.stringify({ refreshToken: "demo", sub: DEMO_SUB }));
  render(<AccountPage />);
  expect(await screen.findByRole("button", { name: "체험 끝내기" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "회원 탈퇴" })).toBeNull();
  expect(screen.queryByRole("button", { name: "동의하고 저장" })).toBeNull();
});
