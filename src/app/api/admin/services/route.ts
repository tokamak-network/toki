import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { FEATURES } from "@/lib/features";
import { featureEnded } from "@/lib/feature-responses";

const DATA_PATH = path.join(process.cwd(), "public/data/services.json");

export async function GET() {
  try {
    const raw = fs.readFileSync(DATA_PATH, "utf-8");
    return NextResponse.json(JSON.parse(raw));
  } catch {
    return NextResponse.json([], { status: 200 });
  }
}

export async function PUT(request: Request) {
  // Writes to the deployed bundle never persisted on serverless hosts anyway.
  if (!FEATURES.adminWrite) return featureEnded("adminWrite");
  try {
    const body = await request.json();
    fs.writeFileSync(DATA_PATH, JSON.stringify(body, null, 2), "utf-8");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: String(e) },
      { status: 500 }
    );
  }
}
