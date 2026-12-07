import { riskLevel, type Mode, type RiskLevel, type RuleStatus, type Scalar } from "./model";
import { arrayOf, isRecord, isScalar, isString, shape } from "./validation";

export const decisions = ["Watch", "Pass", "Investigate"] as const;

type Evidence = {
  mode: Mode;
  observedAt: string;
  tokenObservedAt: string | null;
  scored: number;
  ruleStatuses: { name: string; status: RuleStatus }[];
};

type Decision = {
  id: string;
  timestamp: string;
  poolName: string | null;
  poolAddress: string | null;
  tokenAddress: string | null;
  decision: typeof decisions[number];
  note: string;
  snapshot: Record<"price" | "liquidity" | "volume24h" | "change24h" | "fdv", Scalar>;
  riskLevel: RiskLevel;
  triggeredRules: string[];
};

export type Entry = Decision & Evidence;
type LegacyEntry = Decision & { [Key in keyof Evidence]?: never };

const nullableText = (value: unknown) => value === null || isString(value);
const timestamp = (value: unknown) => isString(value) && Number.isFinite(Date.parse(value));
const baseEntry = shape({
  id: value => isString(value) && value.length > 0,
  timestamp, poolName: nullableText, poolAddress: nullableText, tokenAddress: nullableText,
  decision: value => decisions.some(choice => choice === value), note: isString,
  snapshot: shape({ price: isScalar, liquidity: isScalar, volume24h: isScalar, change24h: isScalar, fdv: isScalar }),
  riskLevel: value => value === "Unavailable" || value === "Low" || value === "Medium" || value === "High",
  triggeredRules: arrayOf(isString),
});

const ruleStatuses = arrayOf(shape({
  name: value => isString(value) && value.length > 0,
  status: value => value === "NO DATA" || value === "TRIGGERED" || value === "OK",
}));
const evidence = shape({
  mode: value => value === "demo" || value === "live",
  observedAt: timestamp,
  tokenObservedAt: value => value === null || timestamp(value),
  scored: value => typeof value === "number" && Number.isInteger(value) && value >= 0,
  ruleStatuses,
});

export function isEntry(value: unknown): value is Entry | LegacyEntry {
  if (!isRecord(value) || !baseEntry(value)) return false;
  const hasEvidence = ["mode", "observedAt", "tokenObservedAt", "scored", "ruleStatuses"].some(key => Object.hasOwn(value, key));
  if (!hasEvidence) return value.riskLevel !== "Unavailable";
  if (!evidence(value)) return false;
  const entry = value as Entry;
  const scored = entry.ruleStatuses.filter(rule => rule.status !== "NO DATA").length;
  const triggers = entry.ruleStatuses.filter(rule => rule.status === "TRIGGERED").map(rule => rule.name);
  return entry.ruleStatuses.length > 0 && entry.scored === scored
    && entry.riskLevel === riskLevel(scored, triggers.length)
    && triggers.length === entry.triggeredRules.length
    && triggers.every((name, index) => name === entry.triggeredRules[index]);
}

export function decisionId(time: number) {
  return globalThis.crypto?.randomUUID?.() ?? `${time.toString(36)}-${Math.random().toString(36).slice(2)}`;
}
