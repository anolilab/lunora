import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import * as React from "react";

import { cn } from "../../lib/utils";

function Avatar({ className, ...props }: AvatarPrimitive.Root.Props): React.ReactElement {
    return <AvatarPrimitive.Root className={cn("relative flex size-8 shrink-0 overflow-hidden rounded-full", className)} data-slot="avatar" {...props} />;
}

function AvatarFallback({ className, ...props }: AvatarPrimitive.Fallback.Props): React.ReactElement {
    return (
        <AvatarPrimitive.Fallback
            className={cn("bg-muted flex size-full items-center justify-center rounded-full", className)}
            data-slot="avatar-fallback"
            {...props}
        />
    );
}

export { Avatar, AvatarFallback };
