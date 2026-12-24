// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import FindPoliciesPage from "@/app/find/policies/page";
import { VERIFICATION } from "@/lib/verification";
import { EMPTY_ANSWERS, saveAnswers, saveListing, saveProfile } from "@/lib/storage";
import { birthDateForAge, makeListing, makeProfile } from "@/lib/__tests__/fixtures";

/** QA체크리스트 "1층 — 목록" 절을 자동화한 것. */

const 익산_대학생 = {
  birthDate: birthDateForAge(23),
  region: "전북특별자치도 익산시" as const,
  status: "대학생" as const,
  incomeBracket: 1,
  housingType: "월세" as const,
};

/** 정책 카드는 상세 화면으로 가는 링크다. 목록 어디에 있든 href 로 찾는다. */
function 카드들(): HTMLElement[] {
  return screen
    .getAllByRole("link")
    .filter((a) => a.getAttribute("href")?.startsWith("/find/policies/"));
}


describe("/find/policies", () => {
  // 마감 여부는 오늘 날짜로 판정한다. 아래 건수는 2026-09-03 기준이라 날짜를
  // 고정하지 않으면 정책 마감일이 지날 때마다 깨진다. Date 만 고정해야
  // findBy* 의 대기 타이머가 그대로 돈다.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-03T12:00:00+09:00"));
  });
  afterAll(() => vi.useRealTimers());

  it("답변을 모두 모름으로 둬도 목록이 뜬다", async () => {
    saveAnswers(EMPTY_ANSWERS);
    render(<FindPoliciesPage />);

    // localStorage 를 읽기 전에는 자리만 잡는다
    expect(await screen.findByRole("heading", { level: 2 })).toBeTruthy();
    // 지역을 답하지 않으면 지역 조건으로 거를 수 없어 익산 한정 정책도 다 후보에
    // 남는다 — 8건 중 마감이 아닌 5건(익산형 청년월세 9/30까지, 상시인 주거급여 분리지급 ·
    // 보증료 지원 · 익산 전입 지원 2건). 국토부 청년월세 · 전북 지역정착 · 익산 이사비는 마감.
    // (2026-11-15 목표 지역 익산시로 정리) 제목은 지금 신청할 수 있는 것만 센다.
    // 금액 헤드라인은 앞 화면(/find/result)이 맡는다 — 여기서 또 보여주지 않는다.
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "받을 수 있는 주거 혜택 5개"
    );
  });

  it("탭 첫 화면 — 상단바 왼쪽 제목 '지원금', 뒤로 가기 · 답 줄 · [조건 수정] · [처음부터 다시]는 없다 (11/23 시안)", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("지원금");
    expect(screen.queryByRole("button", { name: "이전 단계로" })).toBeNull();
    expect(screen.queryByText("23세 · 익산시 · 대학생")).toBeNull();
    expect(screen.queryByRole("link", { name: /조건 수정/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "처음부터 다시" })).toBeNull();
  });

  it("지역 상담 창구 묶음('익산시에서 상담받을 수 있는 곳')을 두지 않는다 (11/17)", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    expect(screen.queryByText(/상담받을 수 있는 곳/)).toBeNull();
  });

  it("제목의 건수와 펼쳐진 카드 수가 같다", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    // 익산 23세 월세 거주 대학생·소득 1구간 → 후보 5건(그중 국토부 청년월세와 익산 이사비·중개보수
    // 2건은 마감 — 이사비는 2026-05-14 예산 소진), 신청 가능 3건(주거급여 분리지급 · 익산 전입 지원 2건),
    // 해당 없음 3건(익산형 청년월세 — 소득 하한, 전북 지역정착 — 재직자, 보증료 지원 — 전세 전용).
    // (2026-11-15 목표 지역 익산시로 정리하면서 다른 지역 29건이 빠졌다)
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "받을 수 있는 주거 혜택 3개"
    );

    const 신청가능영역 = screen.getByRole("region", { name: "받을 수 있는 주거 혜택 3개" });
    expect(within(신청가능영역).getAllByRole("link")).toHaveLength(3);
    // 신청할 수 없는 지원금(마감 2 · 해당 없음 3)은 목록에 없다 (11/17)
    expect(카드들()).toHaveLength(3);
  });

  /*
   * 팀 검수 배지(data/verification.json — Supabase 검수 결과). 검수를 마쳤고 화면 값이
   * 검수한 값과 같을 때만 붙는다. 2026-11-21 에 8건이 모두 검수돼 대조 전인 정책이 없다 —
   * 전입장려금을 이 테스트에서만 미검수로 되돌려 표시를 지킨다.
   */
  it("원문 대조가 된 카드에는 배지가 없고, 대조 전인 카드에만 '원문 대조 전'이 붙는다", async () => {
    const entry = VERIFICATION.policies["iksan-move-in-household-incentive"];
    const { trustLevel } = entry;
    entry.trustLevel = "미검수";
    onTestFinished(() => {
      entry.trustLevel = trustLevel;
    });
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    const 분리지급 = screen.getByRole("link", { name: /청년 주거급여 분리지급/ });
    expect(within(분리지급).queryByText(/원문 확인/)).toBeNull();
    expect(within(분리지급).queryByText("원문 대조 전")).toBeNull();
    const 전입장려금 = screen.getByRole("link", { name: /전입세대 전입장려금/ });
    expect(within(전입장려금).getByText("원문 대조 전")).toBeTruthy();
  });

  it("카드는 3층 — 이름 · 기관 / 금액 + 상태 알약 / 확인할 것(있을 때만). '확인 필요'를 두 번 말하지 않는다 (11/23 시안)", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    const 분리지급 = screen.getByRole("link", { name: /청년 주거급여 분리지급/ });
    expect(within(분리지급).getAllByText("확인 필요")).toHaveLength(1);
    expect(within(분리지급).getByText("확인할 것")).toBeTruthy();
    expect(분리지급.textContent).not.toMatch(/\S 확인 필요$/);
    const 전입장려금 = screen.getByRole("link", { name: /전입세대 전입장려금/ });
    expect(within(전입장려금).getByText("신청 가능")).toBeTruthy();
    expect(within(전입장려금).queryByText("확인할 것")).toBeNull();
  });

  it("카드를 누르면 그 정책의 상세 화면으로 간다", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    // 마감된 정책은 목록에 없으므로(11/17) 신청 가능한 정책으로 본다
    const 분리지급 = screen.getByText("청년 주거급여 분리지급").closest("a");
    expect(분리지급?.getAttribute("href")).toBe("/find/policies/youth-housing-benefit-split-payment");
  });

  it("후보가 있으면 2층 진입 CTA 가 보인다", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    const cta = screen.getByRole("link", { name: /내 월세는 얼마일까/ });
    expect(cta.getAttribute("href")).toBe("/calculate");
  });

  it("계산한 적 있으면 계산 카드가 결과로 간다 — '내 월세 계산 결과 보기' (11/23 시안)", async () => {
    saveAnswers(익산_대학생);
    saveListing(makeListing({ region: "전북특별자치도 익산시" }));
    saveProfile(makeProfile());
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    expect(screen.queryByRole("link", { name: /내 월세는 얼마일까/ })).toBeNull();
    expect(screen.getByRole("link", { name: /내 월세 계산 결과 보기/ }).getAttribute("href")).toBe("/result");
  });

  /*
   * 연세는 이 앱이 다른 앱과 다르게 다루는 계약이다. 2층이 연세 선납액을 월
   * 환산해 지원금을 계산하므로(lib/rent.ts), 1층도 월세 지원 사업의 대상으로
   * 봐야 한다 — 여기서 탈락시키면 1층이 '대상 아님'이라고 한 사람을 2층이
   * 계산해 주는 모순이 된다.
   */
  it("연세 거주자도 월세 지원 사업의 대상으로 본다", async () => {
    saveAnswers({ ...익산_대학생, housingType: "연세" as const });
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    const 신청가능영역 = screen.getByRole("region", { name: /받을 수 있는 주거 혜택/ });
    expect(within(신청가능영역).getByText("청년 주거급여 분리지급")).toBeTruthy();
    expect(screen.getByRole("link", { name: /내 연세 부담은 얼마나 줄까/ })).toBeTruthy();
  });

  /*
   * 2층(계약 조건 → 최종 주거비)은 계약 형태로 월세·연세만 받는다. 전세 거주자를
   * 그리로 보내면 자기 계약을 입력할 방법이 없는 화면에 도착한다. 문구만 전세용으로
   * 바꾸는 건 눌러서 막히는 길을 만드는 것이라, 대신 왜 아직 못 하는지를 말한다.
   */
  it("전세 거주자에게도 계산 입구를 준다 — 문구는 전세 (11/23 전세 계산 추가)", async () => {
    saveAnswers({ ...익산_대학생, housingType: "전세" as const });
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    expect(screen.queryByRole("link", { name: /내 월세는 얼마일까/ })).toBeNull();
    expect(screen.getByRole("link", { name: /내 전세 부담은 얼마일까/ }).getAttribute("href")).toBe("/calculate");
    expect(screen.queryByText(/전세는 아직 계산할 수 없어요/)).toBeNull();
  });

  it("전세 거주자에게는 전세 전용 지원금이 신청 가능으로 뜬다", async () => {
    saveAnswers({ ...익산_대학생, housingType: "전세" as const });
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    const 신청가능영역 = screen.getByRole("region", { name: /받을 수 있는 주거 혜택/ });
    expect(within(신청가능영역).getByText("전세보증금반환보증 보증료 지원")).toBeTruthy();
  });

  it("후보가 없으면 이유를 안내하고 2층 CTA 를 숨긴다", async () => {
    // 익산 전입장려금은 나이 · 상태 조건이 없어 익산 사용자는 늘 후보가 있다 — 목표 지역 밖(전주)으로 만든다.
    saveAnswers({
      ...익산_대학생,
      region: "전북특별자치도 전주시" as const,
      birthDate: birthDateForAge(55),
      housingType: "그 외" as const,
    });
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "아쉽게도 해당되는 주거 혜택이 없어요"
    );
    expect(screen.queryByRole("link", { name: /내 월세는 얼마일까/ })).toBeNull();
  });

  it("시범 지역 밖이면 정보를 모으는 중이라고 밝힌다", async () => {
    saveAnswers({ ...익산_대학생, region: "강원특별자치도 춘천시" as const });
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    expect(screen.getByText(/아직 정보를 모으는 중이라 빠진 지원이 있을 수 있어요/)).toBeTruthy();
  });

  it("익산이면 그 안내가 없다", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    expect(screen.queryByText(/아직 정보를 모으는 중/)).toBeNull();
  });

  it("고지 문구는 접히지 않고 항상 보인다", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);

    await screen.findByRole("heading", { level: 2 });
    expect(screen.getByText(/신청 자격을 확정하지 않습니다/)).toBeTruthy();
  });

  /*
   * 공고 문구·요건·신청 기간·출처는 상세 화면으로 내려갔다. 목록에 남아 있으면
   * 카드 다섯 장이 토글 다섯 개로 끊긴다 (find/PolicyCard.tsx 주석).
   */
  it("카드에는 상태·이름·기관·금액만 남는다", async () => {
    saveAnswers(익산_대학생);
    const { container } = render(<FindPoliciesPage />);
    await screen.findByRole("heading", { level: 2 });

    expect(screen.queryByText(/자세히 보기/)).toBeNull();
    expect(screen.queryByRole("link", { name: "공고 원문 →" })).toBeNull();
    expect(container.textContent).not.toMatch(/공고 원문과 대조/);
  });
});

/**
 * 신청할 수 없는 지원금(마감 · 대상 아님)은 목록에서 뺀다 — 11/17 팀 결정.
 *
 * 예전에는 "다음 회차에 다시 열린다 · 왜 아닌지가 답을 고칠 단서다"라는 이유로 접어서 남겨
 * 두었다. 지금 할 수 있는 것만 보여 주는 쪽으로 바꿨다. 후보가 전부 마감이면 제목이 그렇게 말한다.
 */
describe("/find/policies 신청할 수 없는 지원금", () => {
  it("마감된 카드와 대상이 아닌 카드는 목록에 없다", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);
    await screen.findByRole("heading", { level: 2 });

    expect(screen.queryByText(/신청할 수 없는 지원금/)).toBeNull();
    // 국토부 청년월세는 2026-05-29 에 접수가 끝났다
    expect(screen.queryByText("2026.05.29 접수 마감")).toBeNull();
    // 전북 정착은 재직자만 대상이다
    expect(screen.queryByText(/재직만 신청할 수 있습니다/)).toBeNull();
  });

  it("가장 큰 금액이 마감 건이어도 첫 카드를 차지하지 않는다", async () => {
    saveAnswers(익산_대학생);
    render(<FindPoliciesPage />);
    await screen.findByRole("heading", { level: 2 });

    expect(카드들()[0].textContent).not.toMatch(/접수 마감/);
  });

  // 만 18세 — 신청 가능 쪽에 마감이 섞이지 않는 것이 요점이다.
  it("신청 가능 영역에는 마감된 카드가 없다", async () => {
    saveAnswers({ ...익산_대학생, birthDate: birthDateForAge(18) });
    render(<FindPoliciesPage />);
    await screen.findByRole("heading", { level: 2 });

    const 신청가능영역 = screen.getByRole("region", { name: /받을 수 있는 주거 혜택/ });
    expect(within(신청가능영역).queryByText(/접수 마감/)).toBeNull();
  });

  /*
   * 후보가 있긴 한데 전부 마감인 경우. 그냥 '해당되는 것이 없어요' 라고 하면
   * "너는 대상이 아니다"로 읽히는데, 실제로는 다음 회차를 기다리면 되는 상황이다.
   */
  it("후보가 전부 마감이면 제목이 그렇게 말하고, 카드는 없다", async () => {
    saveAnswers({
      birthDate: birthDateForAge(30),
      region: "전북특별자치도 전주시",
      status: "재직",
      incomeBracket: 2,
      housingType: "월세" as const,
    });
    render(<FindPoliciesPage />);
    await screen.findByRole("heading", { level: 2 });

    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "지금 받을 수 있는 주거 혜택이 없어요"
    );
    expect(카드들()).toHaveLength(0);
  });
});
