import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
    return twMerge(clsx(inputs));
}

/** A copy of `set` with `value` removed if present, added otherwise. */
export function toggleInSet<T>(set: ReadonlySet<T>, value: T): Set<T> {
    const next = new Set(set);

    if (!next.delete(value)) {
        next.add(value);
    }

    return next;
}
