import { useMutation } from "@lunora/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { api } from "../../lunora/_generated/api";

const AcceptInvitePage = (): ReactElement => {
    const { token } = Route.useSearch();
    const navigate = useNavigate();
    const accept = useMutation(api.invitations.accept);
    const [error, setError] = useState<null | string>(token === undefined ? "This invitation link is missing its token." : null);

    const submit = (): void => {
        if (token === undefined) {
            return;
        }

        setError(null);
        void (async () => {
            try {
                const { organizationId } = await accept.mutate({ token });

                await navigate({ params: { organizationId }, to: "/orgs/$organizationId" });
            } catch (error_: unknown) {
                setError(error_ instanceof Error ? error_.message : "could not accept the invitation");
            }
        })();
    };

    return (
        <main className="mx-auto grid max-w-md gap-4 p-6">
            <Card>
                <CardHeader>
                    <CardTitle>Join organization</CardTitle>
                    <CardDescription>Accept the invitation sent to the email address you are signed in with.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3">
                    {error === null ? undefined : <p role="alert">{error}</p>}
                    <Button className="justify-self-start" disabled={token === undefined || accept.pending} onClick={submit} type="button">
                        {accept.pending ? "Accepting…" : "Accept invitation"}
                    </Button>
                </CardContent>
            </Card>
        </main>
    );
};

/**
 * Where an invitation email's link lands. Under `_authed`, so a signed-out visitor goes
 * through `/login` and returns here with the token intact (`requireSession` carries the
 * full href). The token is only read off the URL; accepting is a deliberate click.
 */
export const Route = createFileRoute("/_authed/accept-invite")({
    component: AcceptInvitePage,
    validateSearch: (search: Record<string, unknown>): { token?: string } =>
        typeof search.token === "string" && search.token !== "" ? { token: search.token } : {},
});
