import { hasLocalAnswers, writeLocalContent } from "./storage";
import type { UserDataContent } from "./user-data";

const REGION = "전북특별자치도 익산시";

/** 체험하기의 예시 사용자 — 익산에서 자취하는 대학생. 실제 사람이 아니다. */
export const DEMO_CONTENT: UserDataContent = {
  answers: {
    values: { birthDate: "2003-08-12", region: REGION, status: "대학생", incomeBracket: 1, housingType: "월세" },
    answeredKeys: ["birthDate", "region", "status", "incomeBracket", "housingType"],
  },
  listing: {
    region: REGION,
    contractType: "월세",
    deposit: 3_000_000,
    rentOrYearlyAmount: 400_000,
    managementFee: 50_000,
    oneTimeMoveCost: 0,
    contractStartDate: "2026-10-01",
    months: 12,
    confirmedMatchesActualContract: true,
  },
  profile: {
    values: {
      birthDate: "2003-08-12",
      isStudentOrEmployed: "student",
      livesApartFromParents: true,
      canRegisterResidence: true,
      hasNoHouse: true,
      isContractHolder: true,
      householdSize: 1,
      useOriginHousehold: true,
      ownHouseholdMonthlyIncome: 1_000_000,
      originHouseholdMonthlyIncome: 1_000_000,
      assetsUnder107M: true,
      isBasicLivelihoodRecipient: false,
      isNearPovertyClass: false,
      receivingOtherRentSupport: false,
      jeonbukResidentOverOneYear: true,
      employedInTargetSectorOver3Months: true,
    },
    answeredKeys: null,
  },
  declared: null,
  checklists: { "youth-housing-benefit-split-payment": { eligibility: true, period: true, documents: false } },
  saved: ["youth-housing-benefit-split-payment", "iksan-move-in-student-support", "jeonse-return-guarantee-fee-subsidy"],
  documentChecks: { "youth-housing-benefit-split-payment": ["통장사본", "신분증"] },
  profileCard: null,
  badges: {},
  // 10월은 다 적었고 11월은 월세만 냈다 — 달력에 끝난 달과 진행 중인 달이 함께 보인다
  ledger: {
    v: 1,
    months: {
      "2026-10": { done: { rent: 400_000, fee: 50_000, "policy:youth-housing-benefit-split-payment": 212_000 }, amounts: {} },
      "2026-11": { done: { rent: 400_000 }, amounts: {} },
    },
    oneTime: {},
  },
  houseChecklist: [],
  applied: {},
};

/** 이미 직접 답한 방문자의 기록은 덮어쓰지 않는다. 빈 브라우저에만 예시를 채운다. */
export function seedDemo(): void {
  if (!hasLocalAnswers()) writeLocalContent(DEMO_CONTENT);
}
