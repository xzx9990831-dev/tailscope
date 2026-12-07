import { mode, pools } from "@/lib/coingecko";

export async function GET() {
  const current = mode();
  try {
    return Response.json(await pools(current));
  } catch {
    return Response.json({ mode: current, snapshotNote: null, pools: [], error: "Pool data unavailable." }, { status: 502 });
  }
}
