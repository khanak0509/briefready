import { useEffect, useState } from 'react';

// What the model is "doing" while the skeleton shows, one line at a time. Every line is true: it is a light-hearted
// description of a real step (the checks in src/core/verify.ts), so waiting 3 to 5 seconds teaches something about the
// product instead of staring at grey bars. Cycled every 2.2 s; the first line is the plain one that screen readers get.
const LINES = [
  'Reading every word, even the “asap”s…',
  'Checking each quote against the original, so nothing gets invented…',
  'Hunting for “modern”, “clean” and other words that mean nothing yet…',
  'Asking of every line: did they say it, or did we assume it?',
  'Making sure someone else’s old price does not become the budget…',
  'Almost there. Writing the questions you would have forgotten to ask…',
];

export function Thinking() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % LINES.length), 2200);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <p className="sr-only">The model is reading your request. Every quote it finds is checked against your text before it is shown.</p>
      <p key={i} aria-hidden className="text-[12.5px] text-ink-3 min-h-[20px] animate-fade-in">{LINES[i]}</p>
    </>
  );
}
