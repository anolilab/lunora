import type { FC } from "react";

const KEYWORD = /^(?:import|from|const|export|async|await|function|return|new|default|type)$/;
const STRING = /^["'`]/;
const PUNCT = /^[{}()[\].,;:=><!]+$/;
const SPLIT_WS = /(\s+)/;

const tokenTone = (segment: string): string => {
    if (KEYWORD.test(segment)) {
        return "text-accent-2";
    }

    if (STRING.test(segment)) {
        return "text-accent-3";
    }

    if (PUNCT.test(segment)) {
        return "text-ink-faint";
    }

    return "text-ink-muted";
};

/** One line of code, syntax-tinted in the Aurora token tones. */
const CodeText: FC<{ text: string }> = ({ text }) => {
    if (!text.trim()) {
        return <span className="whitespace-pre"> </span>;
    }

    return (
        <span className="whitespace-pre">
            {text.split(SPLIT_WS).map((segment, index) => {
                if (!segment) {
                    return null;
                }

                return (
                    // eslint-disable-next-line react-x/no-array-index-key -- segments repeat (spaces, punctuation) and never reorder within a line
                    <span className={tokenTone(segment)} key={index}>
                        {segment}
                    </span>
                );
            })}
        </span>
    );
};

export default CodeText;
