"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import policiesData from "@/data/policies.json";
import type { DiscoveryAnswers, DiscoveryStatus, EligibilityProfile, ListingInput, PolicyMeta, RequiredInputKey } from "@/lib/types";
import { getRequiredQuestions, type QuestionDef } from "@/lib/questions";
import { birthYearOptions } from "@/lib/birth";
import { currentDate, formatDotDate, seoulTodayISO } from "@/lib/date";
import { formatKoreanMoney } from "@/lib/money";
import { replaceKeepingEntry, stepHref, useStepParam } from "@/lib/navigation";
import WheelDatePicker from "@/app/WheelDatePicker";

import { buildQuestionSteps } from "@/lib/steps";
import {
  loadAnswers,
  loadEligibilityAnsweredKeys,
  loadListing,
  loadProfile,
  saveAnswers,
  saveEligibilityAnsweredKeys,
  saveProfile,
} from "@/lib/storage";
import {
  AnswerSummaryBar,
  AppShell,
  Button,
  CarriedOver,
  ChoiceCard,
  FieldError,
  MoneyInput,
  NumberInput,
  StepHeader,
  StickyBottomAction,
  TopBar,
} from "@/app/components";
import { ICON_SM, Pencil } from "@/app/components/icons";
import { markReveal } from "@/lib/reveal";
import { questionScope } from "@/lib/scope";

/**
 * 2층 · 판정 질문. 주제별 묶음(lib/steps.ts) 하나가 한 화면이고, 묶음은 주소(?g=)에 있다.
 *
 * 한 화면에 질문이 4~6개라 1층과 달리 진행 표시("2/3 가구 · 소득")를 둔다. 답한 질문은
 * 한 줄로 접고 다음 질문을 화면 안으로 데려온다 — 아래로 내려가며 답하다 보면 위에서 고른
 * 것이 안 보인다는 2026-10-23 멘토링 지적 (docs/기획/2026-11-03-단계-이동-설계.md).
 */

const policies = policiesData as PolicyMeta[];

const DEFAULT_PROFILE: EligibilityProfile = {
  birthDate: "",
  isStudentOrEmployed: "unknown",
  livesApartFromParents: "unknown",
  canRegisterResidence: "unknown",
  hasNoHouse: "unknown",
  isContractHolder: "unknown",
  householdSize: "unknown",
  useOriginHousehold: "unknown",
  ownHouseholdMonthlyIncome: "unknown",
  originHouseholdMonthlyIncome: "unknown",
  assetsUnder107M: "unknown",
  isBasicLivelihoodRecipient: "unknown",
  isNearPovertyClass: "unknown",
  receivingOtherRentSupport: "unknown",
  jeonbukResidentOverOneYear: "unknown",
  employedInTargetSectorOver3Months: "unknown",
};

/**
 * '직접 고른 질문' 기록이 생기기 전에 저장된 프로필. 모름이 아닌 값은 고른 것이 분명하고,
 * 모름은 고른 것인지 기본값인지 알 수 없으니 안 고른 것으로 본다 — 칠하지 않는 쪽이 덜 틀린다.
 */
function answeredFromProfile(profile: EligibilityProfile): RequiredInputKey[] {
  return (Object.keys(DEFAULT_PROFILE) as RequiredInputKey[]).filter((key) => {
    const value = profile[key];
    return value !== "unknown" && value !== "" && value !== undefined;
  });
}

type StudentOrEmployed = EligibilityProfile["isStudentOrEmployed"];

/**
 * 1층 '현재 상태' → 2층 '현재 상태'. 같은 걸 묻는 질문이라 다시 묻지 않고 옮긴다.
 * 2층 선택지가 조금 넓다(재학/휴학, 구직/미취업) — 1층 답은 그 안에 그대로 들어간다.
 */
const STATUS_FROM_FLOOR1: Record<DiscoveryStatus, StudentOrEmployed> = {
  대학생: "student",
  재직: "employed",
  구직: "unemployed",
};

/** 2층에서 고친 현재 상태를 1층 말로. '모름' 은 1층에 없는 답이라 옮기지 않는다. */
const STATUS_TO_FLOOR1: Partial<Record<StudentOrEmployed, DiscoveryStatus>> = {
  student: "대학생",
  employed: "재직",
  unemployed: "구직",
};

/**
 * 프로필과 '직접 고른 질문' 을 저장하고, 고친 생년월일·현재 상태를 1층 답변에도 써 둔다.
 *
 * statusPrefilled: 현재 상태가 1층 답에서 채운 값 그대로인지(이번 방문에 손대지 않았다).
 * 그러면 '직접 고른 질문' 기록에서 뺀다 — 기록에 남으면 다음 방문부터 직접 고른 답으로 보여
 * 1층에서 고쳐 와도 2층이 옛 값을 지킨다. 값 자체는 저장한다("다음" 을 누르면 그 값으로 판정).
 *
 * syncStatus: 현재 상태를 이번 방문에 직접 고쳤는지. 생년월일과 달리 현재 상태는 2층에서
 * 이미 고른 답을 지키므로(1층이 이기지 않는다) 두 화면 값이 다를 수 있다 — 1층에서 나중에
 * 고치고 온 경우다. 그때 열기만 했는데 2층의 옛 답이 1층을 덮으면 방금 한 수정이 사라진다.
 * 그래서 여기서 직접 바꿨을 때만 1층에 쓴다.
 */
function persist(
  profile: EligibilityProfile,
  answered: ReadonlySet<RequiredInputKey>,
  syncStatus: boolean,
  statusPrefilled: boolean,
): void {
  saveProfile(profile);
  saveEligibilityAnsweredKeys(
    [...answered].filter((key) => !(statusPrefilled && key === "isStudentOrEmployed")),
  );

  // 1층 답을 프리필의 기준으로 삼았으므로, 안 써 두면 다음에 이 화면에 들어올 때
  // 1층의 옛 값이 다시 이겨서 방금 한 수정이 사라진다. 두 화면이 같은 값을 보게 붙여 둔다.
  const answers = loadAnswers();
  let next = answers;
  if (profile.birthDate && answers.birthDate !== profile.birthDate) {
    next = { ...next, birthDate: profile.birthDate };
  }
  // 1층을 건너뛴 사람(status 가 없다)의 답변은 만들지 않는다 — 지역의 규칙과 같다.
  const status = STATUS_TO_FLOOR1[profile.isStudentOrEmployed];
  if (syncStatus && answers.status && status && answers.status !== status) {
    next = { ...next, status };
  }
  if (next !== answers) saveAnswers(next);
}

type QuestionStep = ReturnType<typeof buildQuestionSteps>[number];

const BIRTH_REQUIRED = "생년월일을 입력해주세요.";

/**
 * 넘어가기 전에 막는 질문. 생년월일만 '모름' 이 없다 — 나이 요건 때문이다.
 * 나머지는 비워 두면 모름이고, 모름도 답이다.
 */
function blockingQuestion(group: QuestionStep, profile: EligibilityProfile): QuestionDef | null {
  return group.questions.find((q) => q.key === "birthDate" && !profile.birthDate) ?? null;
}

/**
 * 고르면 끝나는 질문만 접는다(예/아니오/모름, 날짜 '확인').
 * 숫자 칸은 언제 다 쳤는지 알 수 없고, 칸을 떠날 때 접으면 다음 칸을 누르려던 손가락
 * 밑에서 화면이 움직인다. 목록(select)은 키보드 화살표 하나에도 change 가 나서 접지 않는다.
 */
const FOLDS_ON_ANSWER: ReadonlySet<QuestionDef["type"]> = new Set(["boolean", "date"]);

/* globals.css 의 prefers-reduced-motion 규칙은 CSS 애니메이션만 끈다. scrollIntoView 의
   behavior 는 별개라 여기서 직접 물어본다 (WheelDatePicker 와 같은 방법). */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

function scrollToField(el: HTMLElement | undefined): void {
  // jsdom 에는 scrollIntoView 가 없다 — 테스트가 대역을 단다.
  el?.scrollIntoView?.({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/** 접힌 줄에 쓰는 답. 선택지 문구와 같은 말을 쓴다. */
function answerText(question: QuestionDef, value: unknown): string {
  if (value === "unknown" || value === "" || value === undefined) return "모름";
  if (question.type === "boolean") return value === true ? "그렇다" : "아니다";
  if (question.type === "date" && typeof value === "string") return formatDotDate(value);
  if (question.type === "number" && typeof value === "number") {
    return question.money ? formatKoreanMoney(value) : String(value);
  }
  if (question.type === "select") {
    return question.options?.find((o) => o.value === value)?.label ?? String(value);
  }
  return String(value);
}

/** useSearchParams 를 쓰므로 정적 export 에서 본문을 Suspense 안에 둔다. */
export default function EligibilityPage() {
  return (
    <Suspense fallback={<EligibilityLoading />}>
      <EligibilitySteps />
    </Suspense>
  );
}

function EligibilityLoading() {
  return (
    <AppShell>
      <TopBar backHref="/calculate" />
      <p className="mt-10 text-center text-sm text-ink-500">불러오는 중…</p>
    </AppShell>
  );
}

function EligibilitySteps() {
  const router = useRouter();
  const [region, setRegion] = useState<string | null>(null);
  /** 질문을 고르는 기준(lib/scope.ts) — 계약 조건 · 첫 질문 답 · 오늘 */
  const [scopeBase, setScopeBase] = useState<{ listing: Pick<ListingInput, "region" | "contractType">; answers: DiscoveryAnswers; asOf: string } | null>(null);
  const [profile, setProfile] = useState<EligibilityProfile>(DEFAULT_PROFILE);
  const [error, setError] = useState<string | null>(null);
  /**
   * 저장할지. 저장된 프로필이 있었으면 처음부터, 없었으면 이번 방문에 처음 답할 때부터다.
   * 열기만 하고 떠난 사람에게 모두 '모름' 인 프로필을 남기면, 정책 상세·결과 화면이 그 사람을
   * 2층을 마친 사람으로 보고 모름투성이 판정을 보여준다.
   */
  const [saving, setSaving] = useState(false);
  /**
   * 사용자가 직접 고른 질문 (이번 방문 + 저장된 기록). 손대지 않은 질문도 값은 'unknown' 이라,
   * 이게 없으면 '모름' 카드가 고르기 전부터 칠해져 보인다. 판정에는 쓰지 않는다.
   */
  const [answered, setAnswered] = useState<ReadonlySet<RequiredInputKey>>(() => new Set());
  /** 이번 방문에서 답해서 한 줄로 접힌 질문. 누르면 다시 펼친다. */
  const [folded, setFolded] = useState<ReadonlySet<RequiredInputKey>>(() => new Set());
  /** 방금 접은 질문과 화면 안으로 데려올 다음 질문. 렌더가 끝난 뒤 다뤄야 해서 상태로 둔다. */
  const [afterFold, setAfterFold] = useState<{
    folded: RequiredInputKey;
    next: RequiredInputKey | null;
  } | null>(null);
  /**
   * 현재 상태를 1층 답에서 채웠는지. 접힌 줄 밑에 그렇다고 밝힌다 (/calculate 의 지역·계약 형태와
   * 같은 표시). 사용자가 직접 고치면 거둔다.
   */
  const [statusFromFloor1, setStatusFromFloor1] = useState(false);
  /** 현재 상태를 이번 방문에 직접 고쳤는지. persist 가 이때만 1층에 쓴다 (persist 주석). */
  const statusTouched = useRef(false);
  /** 현재 상태를 이번 방문에 1층 답으로 채웠는지. 손대기 전까지는 직접 고른 답으로 저장하지 않는다. */
  const statusPrefilled = useRef(false);
  const fieldRefs = useRef(new Map<RequiredInputKey, HTMLDivElement>());
  const titleRefs = useRef(new Map<RequiredInputKey, HTMLLabelElement>());

  useEffect(() => {
    const listing = loadListing();
    if (!listing) {
      // 계약 조건 없이는 판정할 수 없다. 홈이 아니라 그 입력을 받는 화면으로 보낸다.
      // replace 라 이 화면이 이 탭의 첫 화면이었다면 그 기록도 /calculate 로 옮긴다.
      replaceKeepingEntry(router, "/calculate");
      return;
    }
    setRegion(listing.region);
    const scopeNow = { listing, answers: loadAnswers(), asOf: seoulTodayISO() };
    setScopeBase(scopeNow);

    // 생년월일은 1층과 2층이 나눠 갖는 값이 아니라 하나다. 1층 답을 소스 오브
    // 트루스로 삼아 여기서는 다시 묻지 않고 채워 둔다 — 고치는 건 그대로 된다
    // (아래 저장 effect 가 고친 값을 1층 답변에도 써서 둘을 붙여 둔다).
    //
    // 저장된 프로필이 이기게 두면 안 된다: 1층에서 답하고 2층에 들렀다가 다시
    // 1층으로 돌아가 날짜를 고치고 오면, 방금 고친 값이 옛 프로필에 막힌다.
    const stored = loadProfile();
    const saved = stored ?? DEFAULT_PROFILE;
    const 일층 = loadAnswers();
    const next = { ...saved, birthDate: 일층.birthDate ?? saved.birthDate };
    // 프로필이 없으면 남아 있던 기록도 믿지 않는다 — 고른 값이 없는데 고른 것으로 칠하게 된다.
    const chosen = new Set(stored ? (loadEligibilityAnsweredKeys() ?? answeredFromProfile(stored)) : []);

    // 현재 상태도 1층에서 이미 답했다. 다만 생년월일과 달리 2층에서 직접 고른 답('모름' 포함)이
    // 있으면 그쪽을 지킨다 — 2층 선택지(재학/휴학·구직/미취업)가 더 넓어서, 2층에서 고른 답이
    // 1층 답보다 정확할 수 있다. 채운 값은 고른 답으로 보고(칠한다) 처음부터 접어 둔다.
    // 저장은 하지 않는다(saving 은 그대로) — 채운 것만으로는 답한 게 아니다. "다음" 을 누르면
    // 그때 이 값으로 저장된다. 다만 '직접 고른 질문' 기록에는 넣지 않으므로(persist), 다음 방문에도
    // 여기서 1층 답으로 다시 채운다 — 1층에서 고쳐 오면 2층이 따라간다.
    //
    // 이 지역이 묻지 않는 질문이면 채우지 않는다. 화면에 안 나오는 값을 저장하면 사용자가
    // 본 적도 없는 답이 프로필에 남는다.
    const asksStatus = getRequiredQuestions(questionScope(policies, scopeNow.listing, scopeNow.answers, scopeNow.asOf)).some(
      (q) => q.key === "isStudentOrEmployed",
    );
    if (일층.status && asksStatus && !chosen.has("isStudentOrEmployed")) {
      next.isStudentOrEmployed = STATUS_FROM_FLOOR1[일층.status];
      chosen.add("isStudentOrEmployed");
      statusPrefilled.current = true;
      setFolded(new Set<RequiredInputKey>(["isStudentOrEmployed"]));
      setStatusFromFloor1(true);
    }
    setProfile(next);
    setSaving(stored !== null);
    setAnswered(chosen);
  }, [router]);

  // 첫 질문 후보이면서 지금 접수 중인 정책의 질문만 묻는다(lib/scope.ts, 11/23 ggue). 지역 밖 · 첫 질문에서
  // '해당 없음' · 접수가 끝난 정책만 쓰던 질문은 사라진다 — 결과도 같은 범위로 판정하므로 영향이 없다.
  const steps = useMemo(() => {
    if (region === null || scopeBase === null) return [];
    return buildQuestionSteps(getRequiredQuestions(questionScope(policies, scopeBase.listing, scopeBase.answers, scopeBase.asOf)));
  }, [region, scopeBase]);

  /** 묶음 주소 값(?g=). 질문이 없는 묶음은 빠지므로 지역에 따라 1~3 개다. */
  const groupKeys = useMemo(() => steps.map((_, i) => String(i + 1)), [steps]);
  const { step: stepKey, go } = useStepParam("g", groupKeys, {
    ready: steps.length > 0,
    firstUnanswered: "1",
    // 앞 묶음의 생년월일 없이 ?g=3 으로 바로 들어오면 첫 묶음으로 돌린다.
    isReachable: (k) =>
      steps.slice(0, Number(k) - 1).every((s) => blockingQuestion(s, profile) === null),
  });
  const step = Math.max(0, Number(stepKey) - 1);

  // 뒤로가기로 묶음이 바뀌면 떠난 묶음의 오류 문구를 남기지 않는다.
  useEffect(() => setError(null), [stepKey]);

  useEffect(() => {
    if (afterFold === null) return;
    // 누른 선택지가 접힌 줄로 바뀌며 사라졌다. 포커스를 그 줄로 옮긴다 — 안 옮기면 body 로
    // 떨어져 키보드·스크린리더 사용자가 자리를 잃는다. 화면은 다음 질문 쪽으로 옮긴다.
    fieldRefs.current.get(afterFold.folded)?.querySelector("button")?.focus({ preventScroll: true });
    if (afterFold.next) scrollToField(fieldRefs.current.get(afterFold.next));
    setAfterFold(null);
  }, [afterFold]);

  /** 방금 펼친 질문. 누른 접힌 줄이 사라지므로 렌더 뒤 그 질문 제목으로 포커스를 옮긴다. */
  const [unfolded, setUnfolded] = useState<RequiredInputKey | null>(null);
  useEffect(() => {
    if (unfolded === null) return;
    titleRefs.current.get(unfolded)?.focus({ preventScroll: true });
    setUnfolded(null);
  }, [unfolded]);

  // 답할 때마다 저장한다. "다음" 에서만 저장하면 첫 묶음에서 화살표로 /calculate 에 돌아갔을 때
  // (뒤로가기라 "다음" 을 안 거친다) 그 묶음의 답이 사라진다. 불러오기 전(region === null)의
  // 빈 프로필로 저장된 답을 덮지 않고, 저장할 때가 아니면(saving) 아무것도 쓰지 않는다.
  useEffect(() => {
    if (region === null || !saving) return;
    persist(profile, answered, statusTouched.current, statusPrefilled.current);
  }, [region, saving, profile, answered]);

  function update<K extends keyof EligibilityProfile>(key: K, value: EligibilityProfile[K]) {
    setProfile((prev) => ({ ...prev, [key]: value }));
  }

  function answer(question: QuestionDef, value: unknown, questions: QuestionDef[]) {
    if (question.key === "isStudentOrEmployed") {
      statusTouched.current = true;
      statusPrefilled.current = false;
      setStatusFromFloor1(false);
    }
    update(question.key, value as never);
    setAnswered((prev) => new Set(prev).add(question.key));
    setSaving(true);
    if (!FOLDS_ON_ANSWER.has(question.type)) return;
    const next = new Set(folded).add(question.key);
    setFolded(next);
    const after = questions.slice(questions.indexOf(question) + 1).find((q) => !next.has(q.key));
    setAfterFold({ folded: question.key, next: after?.key ?? null });
  }

  function unfold(key: RequiredInputKey) {
    const next = new Set(folded);
    next.delete(key);
    setFolded(next);
    setUnfolded(key);
  }

  function handleNext() {
    const current = steps[step];
    const blocking = current ? blockingQuestion(current, profile) : null;
    if (blocking) {
      // 아래 한 줄 오류만으로는 긴 묶음에서 어느 질문인지 찾아 올라가야 한다.
      // 그 질문으로 데려가고 제목에 포커스해 스크린리더도 그 질문부터 읽게 한다.
      setError(BIRTH_REQUIRED);
      scrollToField(fieldRefs.current.get(blocking.key));
      titleRefs.current.get(blocking.key)?.focus({ preventScroll: true });
      return;
    }
    setError(null);
    // 손대지 않고 "다음" 을 누른 것도 그 묶음을 이대로(모름으로) 넘기겠다는 답이다 — 예전처럼
    // 여기서 저장한다. 마지막 묶음은 바로 /result 로 가므로 effect 를 기다리지 않고 지금 쓴다.
    persist(profile, answered, statusTouched.current, statusPrefilled.current);
    setSaving(true);
    if (step < steps.length - 1) return go(String(step + 2));
    // 결과 화면 앞 '찾았어요' 한 장 — 여기서 [결과 확인하기]를 누를 때만 보인다(lib/reveal.ts)
    markReveal();
    // 결과 전 '확인할 것'(11/23) — 확인할 조건이 없으면 그 화면이 바로 결과로 넘긴다
    router.push("/result/confirm");
  }

  if (region === null || steps.length === 0) return <EligibilityLoading />;

  const current = steps[step];
  const isLast = step === steps.length - 1;
  /** 앞 묶음은 이름만 남긴다. 누르면 그 묶음 주소로 간다. */
  const summary = steps.slice(0, step).map((s, i) => ({
    key: `g${i + 1}`,
    label: `${i + 1}단계`,
    value: s.title,
    href: stepHref("/eligibility", "g", String(i + 1)),
  }));

  return (
    <AppShell>
      <TopBar backHref="/calculate" />
      <AnswerSummaryBar
        lead={
          <span className="inline-flex min-h-11 items-center text-sm font-bold text-brand-800">
            {`${step + 1}/${steps.length} ${current.title}`}
          </span>
        }
        items={summary}
      />

      <main key={stepKey} className="step-in flex flex-1 flex-col gap-8 py-7">
        <StepHeader title={current.heading} />

        {current.questions.map((q) => (
          <QuestionField
            key={q.key}
            question={q}
            value={profile[q.key]}
            chosen={answered.has(q.key)}
            folded={folded.has(q.key)}
            hint={
              q.key === "isStudentOrEmployed" && statusFromFloor1 ? (
                <CarriedOver>앞에서 골랐어요</CarriedOver>
              ) : undefined
            }
            onChange={(v) => answer(q, v, current.questions)}
            onUnfold={() => unfold(q.key)}
            fieldRef={(el) => {
              if (el) fieldRefs.current.set(q.key, el);
              else fieldRefs.current.delete(q.key);
            }}
            titleRef={(el) => {
              if (el) titleRefs.current.set(q.key, el);
              else titleRefs.current.delete(q.key);
            }}
          />
        ))}

        {error && <FieldError>{error}</FieldError>}
      </main>

      <StickyBottomAction>
        <Button onClick={handleNext}>{isLast ? "결과 확인하기" : "다음"}</Button>
      </StickyBottomAction>
    </AppShell>
  );
}

function QuestionField({
  question,
  value,
  chosen,
  folded,
  hint,
  onChange,
  onUnfold,
  fieldRef,
  titleRef,
}: {
  question: QuestionDef;
  value: unknown;
  /** 사용자가 직접 고른 질문인지. 아니면 값이 'unknown' 이어도 '모름' 카드를 칠하지 않는다. */
  chosen: boolean;
  folded: boolean;
  /** 질문 밑에 붙는 한 줄. 1층에서 이어받았다는 표시에 쓴다 — 접혀 있어도 보인다. */
  hint?: React.ReactNode;
  onChange: (value: unknown) => void;
  onUnfold: () => void;
  fieldRef: (el: HTMLDivElement | null) => void;
  titleRef: (el: HTMLLabelElement | null) => void;
}) {
  // 손대지 않은 질문도 값은 'unknown' 이다(판정은 모름). 화면에서는 직접 고른 모름만 칠한다.
  const isUnknown = chosen && value === "unknown";
  // 라벨을 for/id 로 묶는다. 묶이지 않으면 스크린리더가 입력칸을 이름 없이 읽고,
  // 라벨을 눌러도 칸에 포커스가 가지 않는다.
  const inputId = `q-${question.key}`;

  if (folded) {
    const text = answerText(question, value);
    return (
      <div ref={fieldRef} className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onUnfold}
          aria-label={`${question.shortLabel} 고치기: ${text}`}
          className="focus-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-control bg-surface px-4 py-2.5 text-left shadow-card transition-colors hover:bg-brand-50"
        >
          <span className="min-w-0 truncate text-sm">
            <span className="font-semibold text-ink-500">{question.shortLabel}</span>
            <span aria-hidden="true" className="px-1.5 text-ink-300">
              ·
            </span>
            <span className="font-bold text-ink-900">{text}</span>
          </span>
          <Pencil size={ICON_SM} aria-hidden="true" className="shrink-0 text-ink-300" />
        </button>
        {hint}
      </div>
    );
  }

  return (
    <div ref={fieldRef} className="flex flex-col gap-3">
      {/* tabIndex -1: 미답으로 "다음" 을 누르면 여기로 포커스를 옮긴다. 탭 순서에는 넣지 않는다. */}
      <label
        ref={titleRef}
        htmlFor={inputId}
        tabIndex={-1}
        className="rounded-control text-base font-bold leading-snug text-ink-900 focus-ring outline-none"
      >
        {question.label}
      </label>

      {/* 생년월일 — 계약 시작일과 같은 휠 피커를 쓴다. 앱 안에 날짜 UI 가
          두 종류이면 같은 동작을 두 번 배워야 한다.
          연도는 최신 생년(만 18세)이 맨 위다. <input type="date"> 는 오늘(2026)부터
          시작해서 청년이 19년을 거슬러 올라가야 했다. */}
      {question.type === "date" && (
        <WheelDatePicker
          id={inputId}
          label={question.label}
          years={birthYearOptions(currentDate().getFullYear())}
          value={typeof value === "string" ? value : ""}
          onChange={(v) => onChange(v)}
        />
      )}

      {question.type === "boolean" && (
        <div className="flex flex-col gap-2">
          <ChoiceCard active={value === true} onClick={() => onChange(true)}>
            그렇다
          </ChoiceCard>
          <ChoiceCard active={value === false} onClick={() => onChange(false)}>
            아니다
          </ChoiceCard>
          {question.allowUnknown && (
            <ChoiceCard active={isUnknown} onClick={() => onChange("unknown")}>
              모름
            </ChoiceCard>
          )}
        </div>
      )}

      {/* 빈 칸 = 모름이다. 예전에는 '모름' 을 두 번 누르면 값이 0 이 됐고, 소득 0원은
          모든 소득 상한을 통과해 '예상 적용' 으로 잘못 판정됐다. 칸을 비활성화하지
          않으므로 숫자를 입력하면 모름이 자연스럽게 풀린다. */}
      {question.type === "number" && (
        <div className="flex flex-col gap-2">
          {/* 빈 칸 = 모름이다. MoneyInput 은 0 하나 더/덜 친 실수를 그 자리에서
              읽어준다 (F1-8). 금액이 아닌 숫자(가구원 수)는 환산이 없다. */}
          {question.money ? (
            <MoneyInput
              id={inputId}
              value={typeof value === "number" ? value : null}
              onChange={(won) => onChange(won === null ? "unknown" : won)}
            />
          ) : (
            <NumberInput
              id={inputId}
              value={typeof value === "number" ? value : null}
              onChange={(v) => onChange(v === null ? "unknown" : v)}
            />
          )}
          {question.allowUnknown && (
            <ChoiceCard active={isUnknown} onClick={() => onChange("unknown")}>
              모름
            </ChoiceCard>
          )}
        </div>
      )}

      {question.type === "select" && (
        <select
          id={inputId}
          className="input"
          value={typeof value === "string" ? value : "unknown"}
          onChange={(e) => onChange(e.target.value)}
        >
          {question.options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
          {question.allowUnknown && <option value="unknown">모름</option>}
        </select>
      )}
      {hint}
    </div>
  );
}
