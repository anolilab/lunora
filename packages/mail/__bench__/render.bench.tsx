import { describe, test } from "vitest";

import renderEmail from "../src/render";

/**
 * `renderEmail` runs for every send()/queue() that uses a `react` template: one
 * React pass, and the text converted from that markup.
 */

const rows = Array.from({ length: 30 }, (_, index) => `Line item ${String(index)} — a product with a reasonably long description`);

const element = (
    <html lang="en">
        <head>
            <title>Your order</title>
        </head>
        <body>
            <h1>Welcome, Alice!</h1>
            <p>Thanks for joining Lunora. We are glad to have you on board.</p>
            <img alt="logo" src="https://example.com/logo.png" />
            <table>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row}>
                            <td>{row}</td>
                            <td>
                                <a href="https://example.com/item">View</a>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </body>
    </html>
);

describe("renderEmail: HTML + plain text", () => {
    test("a 30 row order mail", async ({ bench }) => {
        await bench("a 30 row order mail", async () => {
            await renderEmail(element);
        }).run();
    });
});
