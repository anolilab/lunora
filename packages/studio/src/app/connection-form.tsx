import type { ReactElement } from "react";
import { useId, useState } from "react";

import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { useT } from "../i18n/i18n-context";
import type { ConnectionControls, ConnectionProblem } from "./use-connections";

interface ConnectionFormProps {
    readonly add: ConnectionControls["add"];
    readonly defaultUrl: ConnectionControls["defaultUrl"];
    /** `data-testid` prefix: `${testId}-token`, `-name`, `-url`, `-remember`, `-submit`. */
    readonly testId: string;
}

/** Add a connection: the login page and the header switcher render the same form. */
const ConnectionForm = ({ add, defaultUrl, testId }: ConnectionFormProps): ReactElement => {
    const t = useT();
    const id = useId();
    const [name, setName] = useState("");
    const [problem, setProblem] = useState<ConnectionProblem | undefined>(undefined);
    const [remember, setRemember] = useState(false);
    const [token, setToken] = useState("");
    const [url, setUrl] = useState("");

    // Structurally typed (not `React.FormEvent`, which the lint flags as
    // deprecated) — all we need off the submit event is `preventDefault`.
    const submit = (event: { preventDefault: () => void }): void => {
        event.preventDefault();

        if (token.trim() !== "") {
            setProblem(add({ name, remember, token, url }));
        }
    };

    return (
        // `noValidate`: the browser's own URL bubble would hide the reason shown under the field.
        <form className="flex flex-col gap-4" data-testid={`${testId}-form`} noValidate onSubmit={submit}>
            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-token`}>{t("admin token")}</Label>
                <Input
                    autoComplete="off"
                    autoFocus
                    data-testid={`${testId}-token`}
                    id={`${id}-token`}
                    onChange={(event) => {
                        setToken(event.target.value);
                    }}
                    placeholder="LUNORA_ADMIN_TOKEN"
                    type="password"
                    value={token}
                />
                <p className="text-[11px] text-muted-foreground">
                    {t("From your worker's LUNORA_ADMIN_TOKEN — your project's .dev.vars in dev, or a deployment secret in production.")}
                </p>
            </div>

            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-name`}>{t("Connection name (optional)")}</Label>
                <Input
                    aria-describedby={problem === "name-taken" ? `${id}-name-error` : undefined}
                    aria-invalid={problem === "name-taken"}
                    autoCapitalize="none"
                    autoComplete="off"
                    data-testid={`${testId}-name`}
                    id={`${id}-name`}
                    onChange={(event) => {
                        setName(event.target.value);
                        setProblem(undefined);
                    }}
                    placeholder="production"
                    spellCheck={false}
                    value={name}
                />
                {problem === "name-taken" && (
                    <p className="text-[11px] text-destructive" data-testid={`${testId}-name-error`} id={`${id}-name-error`} role="alert">
                        {t("Another connection has this name. Enter a different one.")}
                    </p>
                )}
            </div>

            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-url`}>{t("Worker URL (optional)")}</Label>
                <Input
                    aria-describedby={problem === "invalid-url" ? `${id}-url-error` : undefined}
                    aria-invalid={problem === "invalid-url"}
                    autoCapitalize="none"
                    autoComplete="off"
                    data-testid={`${testId}-url`}
                    id={`${id}-url`}
                    onChange={(event) => {
                        setUrl(event.target.value);
                        setProblem(undefined);
                    }}
                    placeholder="https://app.example.com"
                    spellCheck={false}
                    type="url"
                    value={url}
                />
                {problem === "invalid-url" && (
                    <p className="text-[11px] text-destructive" data-testid={`${testId}-url-error`} id={`${id}-url-error`} role="alert">
                        {t("Enter a full https:// URL. http:// works only for localhost.")}
                    </p>
                )}
                {defaultUrl !== undefined && <p className="text-[11px] text-muted-foreground">{t("Leave empty to use {url}.", { url: defaultUrl })}</p>}
            </div>

            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-remember`}>
                    <Checkbox checked={remember} data-testid={`${testId}-remember`} id={`${id}-remember`} onCheckedChange={setRemember} />
                    {t("Remember on this device")}
                </Label>
                <p className="text-[11px] text-muted-foreground">
                    {t("Saves the token in this browser's storage. Otherwise it is gone when you close or reload the page.")}
                </p>
            </div>

            <Button data-testid={`${testId}-submit`} disabled={token.trim() === ""} type="submit">
                {t("Connect")}
            </Button>
        </form>
    );
};

export default ConnectionForm;
