import type { ReactElement } from "react";

import { useT } from "../i18n/i18n-context";
import { Button } from "./ui/button";

interface CursorPagerProps {
    /** The page on screen; `undefined` on the first one. */
    readonly cursor: string | undefined;
    readonly nextCursor: string | undefined;
    readonly onFirst: () => void;
    readonly onNext: (cursor: string) => void;
    /** Prefix of the buttons' test ids. */
    readonly testId: string;
}

/** First/next buttons for a keyset-paged list, which cannot step back a page. Renders nothing when one page holds it all. */
const CursorPager = ({ cursor, nextCursor, onFirst, onNext, testId }: CursorPagerProps): ReactElement | undefined => {
    const t = useT();

    if (cursor === undefined && nextCursor === undefined) {
        return undefined;
    }

    return (
        <div className="flex justify-end gap-1.5">
            {cursor !== undefined && (
                <Button data-testid={`${testId}-first-page`} onClick={onFirst} size="sm" type="button" variant="outline">
                    {t("First page")}
                </Button>
            )}
            {nextCursor !== undefined && (
                <Button
                    data-testid={`${testId}-next-page`}
                    onClick={() => {
                        onNext(nextCursor);
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {t("Next page")}
                </Button>
            )}
        </div>
    );
};

export default CursorPager;
