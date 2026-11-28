"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewExerciseAction } from "@/app/actions";
export default function ReviewButton({ id, status }: { id: string; status: "draft" | "reviewed" }) {
  const [p, start] = useTransition(); const router = useRouter();
  return <button className="btn ghost sm" disabled={p} onClick={() => start(async () => { await reviewExerciseAction(id, status === "reviewed" ? "draft" : "reviewed"); router.refresh(); })}>{status === "reviewed" ? "Quitar marca de revisado" : "Marcar como revisado por mí"}</button>;
}
