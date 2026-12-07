import { mode } from "@/lib/coingecko";
import { Dashboard } from "./dashboard";

export const dynamic = "force-dynamic";

export default function Page() {
  return <Dashboard mode={mode()} />;
}
