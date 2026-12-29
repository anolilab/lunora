import type { ReactElement } from "react";

interface IconProps {
    readonly className?: string;
    /** Path data on a 24×24 grid. */
    readonly d: string;
    readonly strokeWidth?: number;
}

/** A decorative single-path stroke icon in the current text colour. */
export const Icon = ({ className, d, strokeWidth = 1.6 }: IconProps): ReactElement => (
    <svg
        aria-hidden="true"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
        viewBox="0 0 24 24"
    >
        <path d={d} />
    </svg>
);

export const ChevronRight = ({ className, strokeWidth }: Omit<IconProps, "d">): ReactElement => (
    <Icon className={className} d="m9 6 6 6-6 6" strokeWidth={strokeWidth} />
);
