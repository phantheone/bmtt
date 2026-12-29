import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { addBlockedSlot, removeBlockedSlot } from "@/lib/store";
import { adminBlockSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = adminBlockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid block request" },
        { status: 400 }
      );
    }

    const block = await addBlockedSlot({
      blockDate: parsed.data.blockDate,
      slotTime: parsed.data.slotTime ?? null,
      reason: parsed.data.reason,
    });

    return NextResponse.json({ block }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/blocks error:", error);
    return NextResponse.json({ error: "Could not block slot" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing block id" }, { status: 400 });
    }
    const removed = await removeBlockedSlot(id);
    return NextResponse.json({ removed });
  } catch (error) {
    console.error("DELETE /api/admin/blocks error:", error);
    return NextResponse.json({ error: "Could not remove block" }, { status: 500 });
  }
}
