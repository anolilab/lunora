import type { ReactElement } from "react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";

import createMailer from "../src/create-mailer";
import renderEmail from "../src/render";
import type { MailTransport, SendPayload } from "../src/types";

const WelcomeEmail = ({ name }: { name: string }) => (
    <html lang="en">
        <body>
            <h1>Welcome, {name}!</h1>
            <p>Thanks for joining Lunora.</p>
        </body>
    </html>
);

describe("renderEmail", () => {
    it("renders a React element to HTML and plain text", async () => {
        expect.assertions(5);

        const result = await renderEmail(<WelcomeEmail name="Alice" />);

        // React injects HTML comment markers around interpolated text,
        // so assert on the surrounding text rather than the exact substring.
        expect(result.html).toContain("Alice");
        expect(result.html).toContain("Welcome");
        expect(result.html).toContain("<html");
        // The text converter upper-cases <h1> headings in the plain text output.
        expect(result.text.toLowerCase()).toContain("welcome, alice!");
        expect(result.text).not.toContain("<h1>");
    });

    it("renders the element once for both the HTML and the plain text", async () => {
        expect.assertions(3);

        const onRender = vi.fn<() => number>();
        const Counted = () => {
            onRender();

            return <p>render {String(onRender.mock.calls.length)}</p>;
        };

        const result = await renderEmail(<Counted />);

        expect(onRender).toHaveBeenCalledTimes(1);
        expect(result.html).toContain("render <!-- -->1");
        expect(result.text).toBe("render 1");
    });

    it("puts the mail doctype in front and drops React's preload hints for images", async () => {
        expect.assertions(3);

        const { html } = await renderEmail(
            <html lang="en">
                <head>
                    <link href="https://x.test/font.css" rel="stylesheet" />
                </head>
                <body>
                    <img alt="Logo" src="https://x.test/a.png?a=1&b=2>3" />
                </body>
            </html>,
        );

        expect(html.match(/<!DOCTYPE/gu)).toHaveLength(1);
        expect(html.startsWith('<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN"')).toBe(true);
        // The hint is a <link>, so the only one left is the stylesheet the template wrote.
        expect(html.match(/<link[^>]*>/gu)).toStrictEqual(['<link href="https://x.test/font.css" rel="stylesheet"/>']);
    });

    it("writes one line per table cell, and a link's address only where it differs from its text", async () => {
        expect.assertions(1);

        const { text } = await renderEmail(
            <table>
                <tbody>
                    <tr>
                        <th>Total</th>
                        <td>
                            <a href="https://x.test/pay">Pay now</a>
                        </td>
                        <td>
                            <a href="https://x.test/">https://x.test/</a>
                        </td>
                    </tr>
                </tbody>
            </table>,
        );

        expect(text).toBe("Total\nPay now https://x.test/pay\nhttps://x.test/");
    });

    it("waits for async components", async () => {
        expect.assertions(1);

        const Late = async () => {
            await Promise.resolve();

            return <p>arrived</p>;
        };

        const { text } = await renderEmail(<Late />);

        expect(text).toBe("arrived");
    });

    it("rejects when a component throws, also below a Suspense boundary", async () => {
        expect.assertions(2);

        const Broken = (): ReactElement => {
            throw new Error("template failed");
        };

        await expect(renderEmail(<Broken />)).rejects.toThrow("template failed");
        await expect(
            renderEmail(
                <Suspense fallback="waiting">
                    <Broken />
                </Suspense>,
            ),
        ).rejects.toThrow("template failed");
    });

    it("createMailer.send() renders react templates before handing off to transport", async () => {
        expect.assertions(3);

        const captured: SendPayload[] = [];
        const transport: MailTransport = {
            send: async (payload) => {
                captured.push(payload);

                return { id: "render-1" };
            },
        };
        const mailer = createMailer({ from: "x@x.test", transport });

        await mailer.send({
            react: <WelcomeEmail name="Bob" />,
            subject: "Hi",
            to: "bob@x.test",
        });

        expect(captured[0]?.html).toContain("Bob");
        expect(captured[0]?.html).toContain("Welcome");
        expect(captured[0]?.text?.toLowerCase()).toContain("welcome, bob!");
    });
});
