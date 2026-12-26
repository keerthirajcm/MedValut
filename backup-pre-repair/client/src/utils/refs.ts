import type { Ref } from "../types/api";

export function resolveRef<T>(value: Ref<T> | undefined | null): T | null {
  if (!value || typeof value === "string") {
    return null;
  }

  return value;
}

export function refId(value: Ref<unknown> | undefined | null): string {
  if (!value) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "object" && "id" in value) {
    return String((value as { id: string }).id);
  }

  return "";
}
