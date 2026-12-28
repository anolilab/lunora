import { useSidebar } from "fumadocs-ui/components/sidebar/base";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { PanelLeft, Search } from "lucide-react";
import type { FC } from "react";

/**
 * The docs menu bar shown below `md`, where Fumadocs hides the sidebar behind a
 * drawer. Fumadocs only renders the control that opens that drawer inside its
 * own header, which is off because the site has a fixed navbar — so the drawer
 * has no way in unless we provide one here.
 */
const MobileDocsNav: FC = () => {
    const { open, setOpen } = useSidebar();
    const { setOpenSearch } = useSearchContext();

    return (
        <div className="sticky top-[var(--site-nav-height)] z-30 flex h-12 items-center justify-between border-b border-hairline bg-canvas/95 backdrop-blur-sm md:hidden [grid-area:header]">
            <button
                aria-controls="nd-sidebar-mobile"
                aria-expanded={open}
                aria-label="Open documentation navigation"
                className="flex h-full items-center gap-2.5 font-mono text-kicker text-ink uppercase transition-colors hover:text-ink-muted"
                onClick={() => {
                    setOpen(true);
                }}
                type="button"
            >
                <PanelLeft aria-hidden="true" className="size-4" />
                Docs menu
            </button>
            <button
                aria-label="Search documentation"
                className="-mr-1 flex size-9 items-center justify-center text-ink-muted transition-colors hover:text-ink"
                onClick={() => {
                    setOpenSearch(true);
                }}
                type="button"
            >
                <Search aria-hidden="true" className="size-4" />
            </button>
        </div>
    );
};

export { MobileDocsNav };
