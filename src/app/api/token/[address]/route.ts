import { mode, token, validAddress } from "@/lib/coingecko";

export async function GET(_: Request, { params }: { params: Promise<{ address: string }> }) {
  const current = mode();
  const { address } = await params;
  const empty = { mode: current, info: null, topPools: [] };
  if (!validAddress(address)) return Response.json(empty, { status: 400 });
  try {
    return Response.json(await token(current, address));
  } catch {
    return Response.json(empty, { status: 502 });
  }
}
