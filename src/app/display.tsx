import { numeric } from "@/lib/model";

export function Money({ value, price = false }: { value: unknown; price?: boolean }) {
  const number = numeric(value);
  if (number === null) return "—";
  const prefix = number < 0 ? "-$" : "$";
  const absolute = Math.abs(number);
  const unit = [[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const;
  const scale = !price && unit.find(([size]) => absolute >= size);
  const formatted = scale
    ? (absolute / scale[0]).toLocaleString("en-US", { maximumFractionDigits: 1 }) + scale[1]
    : absolute.toLocaleString("en-US", price || (absolute > 0 && absolute < 0.01)
      ? { maximumSignificantDigits: 5 }
      : { maximumFractionDigits: 2 });
  return <span title={typeof value === "string" && value.startsWith("-") ? `-$${value.slice(1)}` : `$${value}`}>{prefix}{formatted}</span>;
}

export function NumberValue({ value, suffix = "" }: { value: unknown; suffix?: string }) {
  const number = numeric(value);
  return number === null ? "—" : number.toLocaleString("en-US", { maximumFractionDigits: 4 }) + suffix;
}

export function Attribution() {
  return <a className="attribution" href="https://www.coingecko.com/">Data by CoinGecko</a>;
}

export async function getData<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error("Data unavailable");
  return response.json();
}
